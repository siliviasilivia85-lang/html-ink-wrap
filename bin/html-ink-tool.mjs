#!/usr/bin/env node
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = resolve(packageRoot, 'dist/html-ink-wrap-tool.html')
const output = resolve(process.argv[2] || 'html-ink-wrap-tool.html')

if (!existsSync(source)) {
  console.error('本地工具页尚未生成，请先在源码目录执行 npm run build。')
  process.exit(1)
}

mkdirSync(dirname(output), { recursive: true })
copyFileSync(source, output)
console.log(`已复制本地工具页：${output}`)
