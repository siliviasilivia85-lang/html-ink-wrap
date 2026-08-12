import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import test from 'node:test'

import { chromium } from 'playwright'

import { createOfflineToolHtml } from '../src/tool-page.mjs'
import { wrapHtml } from '../src/wrap-html.mjs'

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const demoSource = readFileSync(resolve(packageRoot, 'examples/classroom-demo.html'), 'utf8')

async function draw(page, locator, from, to) {
  const box = await locator.boundingBox()
  assert.ok(box)
  await page.mouse.move(box.x + box.width * from.x, box.y + box.height * from.y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * to.x, box.y + box.height * to.y, { steps: 12 })
  await page.mouse.up()
}

async function embeddedState(page) {
  return page.locator('#html-ink-data').evaluate((node) => JSON.parse(node.textContent || '{}'))
}

test('断网课件支持原网页交互、逐页书写、套索、强调、撤销恢复和带批注再打开', { timeout: 90_000 }, async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'html-ink-wrap-browser-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const wrappedPath = join(directory, 'wrapped.html')
  const output = wrapHtml(demoSource, { documentId: 'browser-demo', title: '浏览器课堂示例', pageSelector: '[data-ink-page]' })
  writeFileSync(wrappedPath, output.html, 'utf8')

  const browser = await chromium.launch({ headless: true })
  t.after(() => browser.close())
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })
  const networkRequests = []
  await context.route(/^https?:/, async (route) => {
    networkRequests.push(route.request().url())
    await route.abort()
  })
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.goto(pathToFileURL(wrappedPath).href)

  await page.getByRole('toolbar', { name: '课堂批注工具' }).waitFor()
  assert.equal(networkRequests.length, 0)
  assert.equal(await page.locator('.hiw-toolbar-main').evaluate((node) => node.scrollWidth <= node.clientWidth + 1), true, '桌面端主工具不应依赖横向滚动')
  assert.equal(await page.locator('[data-hiw-panel="classroom"]').isHidden(), true)
  assert.equal(await page.locator('[data-hiw-panel="save"]').isHidden(), true)
  await page.getByRole('button', { name: '课堂工具', exact: true }).click()
  assert.equal(await page.locator('[data-hiw-panel="classroom"]').isVisible(), true)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  assert.equal(await page.locator('[data-hiw-panel="classroom"]').isHidden(), true)
  assert.equal(await page.locator('[data-hiw-panel="save"]').isVisible(), true)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  assert.equal(await page.locator('.hiw-canvas').count(), 2)
  const canvasScale = await page.locator('.hiw-canvas').first().evaluate((canvas) => ({
    backingWidth: canvas.width,
    cssWidth: canvas.getBoundingClientRect().width,
  }))
  assert.ok(canvasScale.backingWidth >= canvasScale.cssWidth * 1.9, '画布应按高像素密度放大')
  assert.equal(await page.locator('html').evaluate((node) => node.classList.contains('hiw-capture')), false)

  await page.locator('#counter').click()
  await assert.doesNotReject(async () => page.getByText('点击次数：1').waitFor())

  await page.getByRole('button', { name: '书写', exact: true }).click()
  const firstCanvas = page.locator('.hiw-canvas').nth(0)
  await draw(page, firstCanvas, { x: 0.18, y: 0.35 }, { x: 0.45, y: 0.48 })
  let state = await embeddedState(page)
  let pageKeys = Object.keys(state.pages)
  assert.equal(pageKeys.length, 2)
  assert.equal(state.pages[pageKeys[0]].objects.length, 1)
  assert.equal(state.pages[pageKeys[1]].objects.length, 0)
  const originalFirstPoint = state.pages[pageKeys[0]].objects[0].points[0].x

  await page.getByRole('button', { name: '套索', exact: true }).click()
  await draw(page, firstCanvas, { x: 0.12, y: 0.27 }, { x: 0.53, y: 0.56 })
  await page.getByRole('button', { name: '复制所选' }).waitFor()
  await page.getByRole('button', { name: '复制所选' }).click()
  state = await embeddedState(page)
  pageKeys = Object.keys(state.pages)
  assert.equal(state.pages[pageKeys[0]].objects.length, 2)
  assert.ok(state.pages[pageKeys[0]].objects[1].points[0].x > originalFirstPoint)
  await page.getByRole('button', { name: '缩小' }).click()
  await page.getByRole('button', { name: '改成当前颜色' }).click()

  const secondCanvas = page.locator('.hiw-canvas').nth(1)
  await secondCanvas.scrollIntoViewIfNeeded()
  await page.getByRole('button', { name: '荧光笔', exact: true }).click()
  await draw(page, secondCanvas, { x: 0.22, y: 0.24 }, { x: 0.7, y: 0.24 })
  state = await embeddedState(page)
  pageKeys = Object.keys(state.pages)
  assert.equal(pageKeys.length, 2)
  assert.deepEqual(pageKeys.map((key) => state.pages[key].objects.length).sort(), [1, 2])

  await page.getByRole('button', { name: '撤销', exact: true }).click()
  state = await embeddedState(page)
  assert.equal(state.pages[pageKeys[1]].objects.length, 0)
  await page.getByRole('button', { name: '重做', exact: true }).click()
  state = await embeddedState(page)
  assert.equal(state.pages[pageKeys[1]].objects.length, 1)

  await page.getByRole('button', { name: '激光指示', exact: true }).click()
  await draw(page, secondCanvas, { x: 0.35, y: 0.42 }, { x: 0.62, y: 0.52 })
  state = await embeddedState(page)
  assert.equal(state.pages[pageKeys[1]].objects.length, 1, '激光轨迹不应写入课件存档')

  await page.getByRole('button', { name: '课堂工具', exact: true }).click()
  await page.getByRole('button', { name: '遮挡答案', exact: true }).click()
  await draw(page, secondCanvas, { x: 0.2, y: 0.56 }, { x: 0.58, y: 0.67 })
  state = await embeddedState(page)
  assert.equal(state.pages[pageKeys[1]].objects.filter((item) => item.type === 'tape').length, 1)
  await page.getByRole('button', { name: '讲课', exact: true }).click()
  const tape = page.locator('.hiw-tape').nth(0)
  await tape.click()
  await assert.doesNotReject(async () => tape.evaluate((node) => {
    if (!node.classList.contains('is-revealed')) throw new Error('遮挡未揭晓')
  }))

  await page.getByRole('button', { name: '课堂工具', exact: true }).click()
  await page.getByRole('button', { name: '图形', exact: true }).click()
  await draw(page, secondCanvas, { x: 0.28, y: 0.74 }, { x: 0.66, y: 0.74 })
  await page.getByRole('button', { name: '橡皮', exact: true }).click()
  await draw(page, secondCanvas, { x: 0.3, y: 0.23 }, { x: 0.48, y: 0.25 })
  state = await embeddedState(page)
  assert.equal(state.pages[pageKeys[1]].objects.filter((item) => item.type === 'shape').length, 1)
  assert.equal(state.pages[pageKeys[1]].objects.filter((item) => item.tool === 'eraser').length, 1)
  await page.getByRole('button', { name: '讲课', exact: true }).click()

  await page.getByRole('button', { name: '课堂工具', exact: true }).click()
  await page.getByRole('button', { name: '聚光灯', exact: true }).click()
  assert.equal(await page.locator('.hiw-spotlight').evaluate((node) => node.classList.contains('is-visible')), true)
  await page.getByRole('button', { name: '课堂工具', exact: true }).click()
  await page.getByRole('button', { name: '幕布', exact: true }).click()
  assert.equal(await page.locator('.hiw-curtain').evaluate((node) => node.classList.contains('is-visible')), true)
  assert.equal(await page.locator('.hiw-spotlight').evaluate((node) => node.classList.contains('is-visible')), false)
  const curtain = page.locator('.hiw-curtain')
  const curtainHandle = page.getByRole('slider', { name: '拖动幕布边缘' })
  const curtainTopBefore = await curtain.evaluate((node) => node.getBoundingClientRect().top)
  const curtainHandleBox = await curtainHandle.boundingBox()
  assert.ok(curtainHandleBox)
  await page.mouse.move(curtainHandleBox.x + curtainHandleBox.width / 2, curtainHandleBox.y + curtainHandleBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(curtainHandleBox.x + curtainHandleBox.width / 2, 690, { steps: 8 })
  await page.mouse.up()
  const curtainTopAfter = await curtain.evaluate((node) => node.getBoundingClientRect().top)
  assert.ok(curtainTopAfter > curtainTopBefore + 80, '拖动幕布边缘后应揭晓更多内容')
  assert.ok(Number(await curtainHandle.getAttribute('aria-valuenow')) > 70)

  const backupEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.getByRole('button', { name: '备份批注', exact: true }).click()
  const backupDownload = await backupEvent
  const backupPath = join(directory, 'backup.json')
  await backupDownload.saveAs(backupPath)
  assert.equal(JSON.parse(readFileSync(backupPath, 'utf8')).schemaVersion, 1)

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.getByRole('button', { name: '清空本页', exact: true }).click()
  state = await embeddedState(page)
  assert.equal(state.pages[pageKeys[1]].objects.length, 0)
  await page.locator('[data-hiw-action="restore"]').setInputFiles(backupPath)
  await page.getByText('批注已经恢复。').waitFor()
  state = await embeddedState(page)
  assert.equal(Object.values(state.pages).reduce((sum, value) => sum + value.objects.length, 0), 6)

  const otherVersion = JSON.parse(readFileSync(backupPath, 'utf8'))
  otherVersion.documentId = 'other-document'
  otherVersion.sourceHash = 'other-source'
  otherVersion.pages = Object.fromEntries(Object.entries(otherVersion.pages).map(([key, value]) => [`other-source:${key.slice(key.indexOf(':') + 1)}`, value]))
  const otherVersionPath = join(directory, 'other-version.json')
  writeFileSync(otherVersionPath, JSON.stringify(otherVersion), 'utf8')
  page.once('dialog', (dialog) => dialog.accept())
  await page.locator('[data-hiw-action="restore"]').setInputFiles(otherVersionPath)
  await page.getByText('已经把能对上的页面批注恢复进来。').waitFor()
  state = await embeddedState(page)
  assert.equal(Object.values(state.pages).reduce((sum, value) => sum + value.objects.length, 0), 6)

  const brokenPath = join(directory, 'broken.json')
  writeFileSync(brokenPath, '{not-json', 'utf8')
  await page.locator('[data-hiw-action="restore"]').setInputFiles(brokenPath)
  await page.getByText('这份批注文件无法识别').waitFor()

  const annotatedEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.getByRole('button', { name: '下载带批注课件', exact: true }).click()
  const annotatedDownload = await annotatedEvent
  const annotatedPath = join(directory, 'annotated.html')
  await annotatedDownload.saveAs(annotatedPath)
  const annotated = readFileSync(annotatedPath, 'utf8')
  assert.match(annotated, /html-ink-runtime/)
  assert.doesNotMatch(annotated, /data-hiw-generated="true"/)

  const reopened = await context.newPage()
  const reopenedErrors = []
  reopened.on('pageerror', (error) => reopenedErrors.push(error.message))
  await reopened.goto(pathToFileURL(annotatedPath).href)
  await reopened.getByRole('toolbar', { name: '课堂批注工具' }).waitFor()
  const reopenedState = await embeddedState(reopened)
  assert.equal(Object.values(reopenedState.pages).reduce((sum, value) => sum + value.objects.length, 0), 6)
  assert.deepEqual(reopenedErrors, [])
  assert.deepEqual(pageErrors, [])
})

test('笔具调节提供 12 色快捷选择与笔、荧光笔、橡皮大小按钮', { timeout: 60_000 }, async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'html-ink-controls-browser-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const wrappedPath = join(directory, 'controls.html')
  writeFileSync(wrappedPath, wrapHtml(demoSource, { documentId: 'controls-demo', pageSelector: '[data-ink-page]' }).html, 'utf8')

  const browser = await chromium.launch({ headless: true })
  t.after(() => browser.close())
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(pathToFileURL(wrappedPath).href)
  await page.getByRole('toolbar', { name: '课堂批注工具' }).waitFor()

  await page.getByRole('button', { name: '笔', exact: true }).click()
  await page.getByRole('button', { name: '调整当前笔具', exact: true }).click()
  const swatches = page.locator('[data-hiw-color]')
  assert.equal(await swatches.count(), 12)
  const swatchSizes = await swatches.evaluateAll((nodes) => nodes.map((node) => ({ width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height })))
  assert.equal(swatchSizes.every(({ width, height }) => width >= 43.5 && height >= 43.5), true, '快捷颜色应保留约 44px 触点')
  assert.equal(await page.getByRole('button', { name: '使用红色', exact: true }).getAttribute('aria-pressed'), 'true')
  await page.getByRole('button', { name: '使用蓝色', exact: true }).click()
  assert.equal(await page.getByRole('button', { name: '使用蓝色', exact: true }).getAttribute('aria-pressed'), 'true')
  const penSizeBefore = Number(await page.locator('[data-hiw-setting-value="size"]').textContent())
  await page.getByRole('button', { name: '笔画变粗', exact: true }).click()
  const penSizeAfter = Number(await page.locator('[data-hiw-setting-value="size"]').textContent())
  assert.ok(penSizeAfter > penSizeBefore)
  assert.equal(Number(await page.locator('[data-hiw-setting="size"]').inputValue()), penSizeAfter)

  const firstCanvas = page.locator('.hiw-canvas').first()
  await draw(page, firstCanvas, { x: 0.12, y: 0.2 }, { x: 0.36, y: 0.28 })
  let state = await embeddedState(page)
  const firstKey = Object.keys(state.pages)[0]
  const penStroke = state.pages[firstKey].objects.at(-1)
  assert.equal(penStroke.tool, 'pen')
  assert.equal(penStroke.color, '#2d63c8')
  assert.equal(penStroke.size, penSizeAfter)

  await page.getByRole('button', { name: '荧光笔', exact: true }).click()
  await page.locator('[data-hiw-action="tool-options"]').click()
  const highlighterSizeBefore = Number(await page.locator('[data-hiw-setting-value="highlighterSize"]').textContent())
  await page.getByRole('button', { name: '荧光笔变宽', exact: true }).click()
  assert.ok(Number(await page.locator('[data-hiw-setting-value="highlighterSize"]').textContent()) > highlighterSizeBefore)

  await page.getByRole('button', { name: '橡皮', exact: true }).click()
  await page.locator('[data-hiw-action="tool-options"]').click()
  const eraserSizeBefore = Number(await page.locator('[data-hiw-setting-value="eraserSize"]').textContent())
  await page.getByRole('button', { name: '放大橡皮', exact: true }).click()
  const eraserSizeAfter = Number(await page.locator('[data-hiw-setting-value="eraserSize"]').textContent())
  assert.ok(eraserSizeAfter > eraserSizeBefore)
  await draw(page, firstCanvas, { x: 0.15, y: 0.34 }, { x: 0.38, y: 0.36 })
  state = await embeddedState(page)
  const eraserStroke = state.pages[firstKey].objects.at(-1)
  assert.equal(eraserStroke.tool, 'eraser')
  assert.equal(eraserStroke.size, eraserSizeAfter)
  assert.equal(state.pages[firstKey].objects.find((item) => item.tool === 'pen').size, penSizeAfter, '调整橡皮不应改动已有笔迹粗细')
  assert.deepEqual(errors, [])
})

test('本地拖放工具页不执行源课件，并能离线下载可书写文件', { timeout: 60_000 }, async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'html-ink-tool-browser-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const toolPath = join(directory, 'tool.html')
  const sourcePath = join(directory, 'source.html')
  writeFileSync(toolPath, createOfflineToolHtml(), 'utf8')
  writeFileSync(sourcePath, demoSource, 'utf8')

  const browser = await chromium.launch({ headless: true })
  t.after(() => browser.close())
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1100, height: 820 } })
  const requests = []
  await context.route(/^https?:/, async (route) => {
    requests.push(route.request().url())
    await route.abort()
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(pathToFileURL(toolPath).href)
  await page.locator('#source-file').setInputFiles(sourcePath)
  await page.getByText('课件已经读入，可以生成可书写版本。').waitFor()
  assert.equal(await page.locator('#counter').count(), 0, '源课件不能在工具页里运行')
  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: '生成并下载可书写课件' }).click()
  const download = await downloadEvent
  const outputPath = join(directory, 'tool-output.html')
  await download.saveAs(outputPath)
  const output = readFileSync(outputPath, 'utf8')
  assert.match(output, /data-html-ink-wrap="html-ink-wrap-v1"/)
  assert.match(output, /课堂批注工具/)
  assert.equal(requests.length, 0)
  assert.deepEqual(errors, [])
})

test('平板触摸视口可点写且工具栏不造成页面横向溢出', { timeout: 60_000 }, async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'html-ink-touch-browser-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const wrappedPath = join(directory, 'touch.html')
  writeFileSync(wrappedPath, wrapHtml(demoSource, { documentId: 'touch-demo', pageSelector: '[data-ink-page]' }).html, 'utf8')

  const browser = await chromium.launch({ headless: true })
  t.after(() => browser.close())
  const context = await browser.newContext({
    viewport: { width: 820, height: 1180 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(pathToFileURL(wrappedPath).href)
  await page.getByRole('toolbar', { name: '课堂批注工具' }).waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
  const toolbarTargetHeights = await page.locator('.hiw-toolbar button').evaluateAll((nodes) => nodes.filter((node) => node.getClientRects().length > 0).map((node) => node.getBoundingClientRect().height))
  assert.equal(toolbarTargetHeights.every((height) => height >= 43.5), true, '平板工具触点应至少约 44px 高')
  await page.locator('#counter').tap()
  await page.getByText('点击次数：1').waitFor()
  await page.getByRole('button', { name: '书写', exact: true }).tap()
  const canvas = page.locator('.hiw-canvas').first()
  const box = await canvas.boundingBox()
  assert.ok(box)
  const visibleY = Math.min(980, Math.max(80, box.y + box.height * 0.5))
  await page.touchscreen.tap(box.x + box.width * 0.5, visibleY)
  await page.waitForFunction(() => {
    const state = JSON.parse(document.getElementById('html-ink-data')?.textContent || '{}')
    return Object.values(state.pages || {}).some((value) => Array.isArray(value.objects) && value.objects.length > 0)
  })
  const state = await embeddedState(page)
  assert.equal(Object.values(state.pages).reduce((sum, value) => sum + value.objects.length, 0), 1)
  assert.deepEqual(errors, [])
})
