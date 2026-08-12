#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'

import { documentIdFromFileName, wrapHtml } from '../src/wrap-html.mjs'

function usage() {
  console.log(`
把普通 HTML 变成可离线书写的课堂课件

用法：
  html-ink-wrap 原课件.html
  html-ink-wrap 原课件.html -o 可书写课件.html

选项：
  -o, --output <文件>       指定输出文件
  --title <名称>            设置下载和备份时显示的课件名称
  --page-selector <选择器>  指定每一页对应的页面元素
  --force                   允许覆盖已有输出文件
  -h, --help                查看帮助
`)
}

function parseArgs(argv) {
  const result = { input: '', output: '', title: '', pageSelector: '', force: false }
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index]
    if (value === '-h' || value === '--help') return { help: true }
    if (value === '--force') result.force = true
    else if (value === '-o' || value === '--output') result.output = argv[++index] || ''
    else if (value === '--title') result.title = argv[++index] || ''
    else if (value === '--page-selector') result.pageSelector = argv[++index] || ''
    else if (!value.startsWith('-') && !result.input) result.input = value
    else throw new Error(`无法识别的参数：${value}`)
  }
  return result
}

function defaultOutput(inputPath) {
  const extension = extname(inputPath) || '.html'
  const name = basename(inputPath, extension)
  return join(dirname(inputPath), `${name}-可书写${extension}`)
}

try {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    usage()
    process.exit(0)
  }
  if (!args.input) throw new Error('请先提供一个 HTML 文件。')
  const inputPath = resolve(args.input)
  const outputPath = resolve(args.output || defaultOutput(inputPath))
  if (!existsSync(inputPath)) throw new Error(`没有找到输入文件：${inputPath}`)
  if (existsSync(outputPath) && !args.force) throw new Error(`输出文件已经存在：${outputPath}\n如需覆盖，请加 --force。`)
  const source = readFileSync(inputPath, 'utf8')
  const result = wrapHtml(source, {
    documentId: documentIdFromFileName(inputPath),
    title: args.title || basename(inputPath, extname(inputPath)),
    pageSelector: args.pageSelector,
  })
  writeFileSync(outputPath, result.html, 'utf8')
  console.log(result.changed ? `已生成：${outputPath}` : `文件已经可书写，已复制到：${outputPath}`)
  for (const warning of result.warnings) console.warn(`提醒：${warning}`)
} catch (error) {
  console.error(`无法生成可书写课件：${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
}
