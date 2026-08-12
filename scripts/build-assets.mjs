import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createOfflineToolHtml } from '../src/tool-page.mjs'
import { wrapHtml } from '../src/wrap-html.mjs'

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = resolve(packageRoot, 'dist')
mkdirSync(dist, { recursive: true })

writeFileSync(resolve(dist, 'html-ink-wrap-tool.html'), createOfflineToolHtml(), 'utf8')

const demoPath = resolve(packageRoot, 'examples/classroom-demo.html')
const demo = readFileSync(demoPath, 'utf8')
const wrapped = wrapHtml(demo, {
  documentId: 'classroom-demo',
  title: '函数图像课堂示例',
  pageSelector: '[data-ink-page]',
})
writeFileSync(resolve(dist, 'classroom-demo-writable.html'), wrapped.html, 'utf8')

console.log(`已生成本地工具页和可书写示例：${dist}`)
