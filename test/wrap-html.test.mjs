import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { createOfflineToolHtml } from '../src/tool-page.mjs'
import {
  HTML_INK_MARKER,
  buildPageKey,
  computeSourceHash,
  inspectSourceHtml,
  normalizeDocumentId,
  serializeEmbeddedData,
  wrapHtml,
} from '../src/wrap-html.mjs'

const source = '<!doctype html><html><head></head><body><main data-ink-page id="page-one"><button>原按钮</button></main></body></html>'
const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

test('包装只注入一次，并保留原网页内容', () => {
  const once = wrapHtml(source, { documentId: 'lesson-one', title: '函数课件' })
  const twice = wrapHtml(once.html, { documentId: 'lesson-one', title: '函数课件' })
  assert.equal(once.changed, true)
  assert.equal(twice.changed, false)
  assert.equal(twice.html, once.html)
  assert.match(once.html, new RegExp(`data-html-ink-wrap="${HTML_INK_MARKER}"`))
  assert.match(once.html, /<button>原按钮<\/button>/)
  assert.match(once.html, /课堂批注工具/)
  assert.match(once.html, /pointercancel/)
  assert.match(once.html, /lostpointercapture/)
  assert.match(once.html, /getCoalescedEvents/)
  assert.match(once.html, /ResizeObserver/)
  assert.match(once.html, /hiw-curtain-handle/)
  assert.match(once.html, /拖动幕布边缘/)
  assert.match(once.html, /setPointerCapture/)
  assert.equal((once.html.match(/value:'#[0-9a-f]{6}',label:'[^']+'/g) || []).length, 12)
  assert.match(once.html, /data-hiw-adjust="size"/)
  assert.match(once.html, /data-hiw-adjust="eraserSize"/)
  assert.match(once.html, /笔画变细/)
  assert.match(once.html, /放大橡皮/)
})

test('内嵌数据安全转义危险 HTML 与 script 结束标记', () => {
  const value = serializeEmbeddedData({ title: '</script><img src=x onerror=alert(1)>&\u2028\u2029' })
  assert.doesNotMatch(value, /<\/script/i)
  assert.doesNotMatch(value, /<img/i)
  assert.match(value, /\\u003c\/script\\u003e/)
  assert.deepEqual(JSON.parse(value), { title: '</script><img src=x onerror=alert(1)>&\u2028\u2029' })

  const wrapped = wrapHtml(source, { title: '</script><img src=x>' })
  const configMatch = wrapped.html.match(/<script id="html-ink-config" type="application\/json">([\s\S]*?)<\/script>/)
  assert.ok(configMatch)
  assert.equal(JSON.parse(configMatch[1]).title, '</script><img src=x>')
})

test('页面键、来源指纹与课程标识保持稳定', () => {
  assert.equal(computeSourceHash(source), computeSourceHash(source))
  assert.notEqual(computeSourceHash(source), computeSourceHash(`${source} `))
  assert.equal(buildPageKey('hash', 0, 'logical/page 1'), 'hash:logical-page-1')
  assert.equal(buildPageKey('hash', 0), 'hash:page-1')
  assert.equal(normalizeDocumentId(' 函数 三种表示法 '), '函数-三种表示法')
})

test('运行层包含课堂工具、分页面保存和损坏数据降级结构', () => {
  const html = wrapHtml(source, { documentId: 'lesson-one' }).html
  for (const label of ['讲课', '书写', '荧光笔', '橡皮', '套索', '图形', '遮挡答案', '激光指示', '聚光灯', '幕布', '备份批注', '恢复批注', '下载带批注课件']) {
    assert.match(html, new RegExp(label))
  }
  assert.match(html, /"pages":\{\}/)
  assert.match(html, /批注文件已经损坏/)
  assert.match(html, /批注版本无法识别/)
  assert.match(html, /精确擦除/)
  assert.match(html, /整笔擦除/)
  assert.match(html, /data-hiw-action="classroom-menu"/)
  assert.match(html, /data-hiw-action="save-menu"/)
  assert.match(html, /label:'蓝色'/)
  assert.match(html, /自定义颜色/)
  assert.match(html, /笔画粗细快捷调节/)
  assert.match(html, /橡皮大小快捷调节/)
  assert.match(html, /classroomPanel\.dataset\.hiwPanel='classroom'/)
  assert.match(html, /savePanel\.dataset\.hiwPanel='save'/)
  assert.doesNotMatch(html, /hiw-toolbar-scroll/)
  assert.doesNotMatch(html, /向下拖动工具栏里的/)
  assert.match(html, /schemaVersion/)
})

test('源文件风险只提示，不擅自修改内容安全限制或远程地址', () => {
  const risky = '<html><head><meta http-equiv="Content-Security-Policy" content="script-src \'none\'"><link href="https://example.com/a.css"></head><body></body></html>'
  const warnings = inspectSourceHtml(risky)
  assert.equal(warnings.length, 2)
  const output = wrapHtml(risky).html
  assert.match(output, /Content-Security-Policy/)
  assert.match(output, /https:\/\/example\.com\/a\.css/)
})

test('没有 body 结束标记时安全追加，独立工具页本身完全自包含', () => {
  const fragment = wrapHtml('<main>只有一段内容</main>')
  assert.match(fragment.html, /只有一段内容/)
  assert.match(fragment.html, /html-ink-runtime/)
  const tool = createOfflineToolHtml()
  assert.match(tool, /把 HTML 课件拖到这里/)
  assert.match(tool, /生成并下载可书写课件/)
  assert.doesNotMatch(tool, /<(?:script|link)[^>]+(?:src|href)=["']https?:/i)
})

test('命令行生成默认文件，并拒绝静默覆盖', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'html-ink-wrap-unit-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const input = join(directory, 'lesson.html')
  const output = join(directory, 'lesson-可书写.html')
  writeFileSync(input, source, 'utf8')
  const cli = resolve(packageRoot, 'bin/html-ink-wrap.mjs')
  const first = spawnSync(process.execPath, [cli, input], { encoding: 'utf8' })
  assert.equal(first.status, 0, first.stderr)
  assert.match(first.stdout, /已生成/)
  assert.match(readFileSync(output, 'utf8'), /html-ink-runtime/)
  const second = spawnSync(process.execPath, [cli, input], { encoding: 'utf8' })
  assert.equal(second.status, 1)
  assert.match(second.stderr, /输出文件已经存在/)
})
