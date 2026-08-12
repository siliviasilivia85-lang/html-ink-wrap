import { createHash } from 'node:crypto'
import { basename, extname } from 'node:path'

import {
  HTML_INK_MARKER,
  HTML_INK_SCHEMA_VERSION,
  buildRuntimePayload,
  serializeEmbeddedData,
} from './runtime-assets.mjs'

export { HTML_INK_MARKER, HTML_INK_SCHEMA_VERSION, serializeEmbeddedData }

export function computeSourceHash(html) {
  return createHash('sha256').update(String(html)).digest('hex').slice(0, 24)
}

export function normalizeDocumentId(value) {
  const normalized = String(value || 'lesson')
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}._-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
  return normalized || 'lesson'
}

export function documentIdFromFileName(fileName) {
  const name = basename(String(fileName || 'lesson.html'), extname(String(fileName || 'lesson.html')))
  return normalizeDocumentId(name)
}

export function buildPageKey(sourceHash, pageIndex, sourceHint = '') {
  const hint = String(sourceHint).trim().replace(/[^a-zA-Z0-9._:-]+/g, '-').slice(0, 120)
  return `${sourceHash}:${hint || `page-${pageIndex + 1}`}`
}

export function inspectSourceHtml(html) {
  const source = String(html)
  const warnings = []
  if (!/<html[\s>]/i.test(source)) warnings.push('没有找到完整的 <html> 结构；仍会包装，但建议先确认源文件能独立打开。')
  if (!/<\/body\s*>/i.test(source)) warnings.push('没有找到 </body>；书写层会追加在文件末尾。')
  if (/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy/i.test(source)) {
    warnings.push('源文件设置了内容安全限制，可能会阻止单文件中的书写功能；工具不会擅自放宽它。')
  }
  if (/(?:src|href)\s*=\s*["']https?:\/\//i.test(source) || /url\(\s*["']?https?:\/\//i.test(source)) {
    warnings.push('源文件仍引用网络资源；本工具只让批注层离线，不会自动下载第三方图片、字体或脚本。')
  }
  return warnings
}

export function wrapHtml(html, options = {}) {
  const source = String(html)
  const warnings = inspectSourceHtml(source)
  if (source.includes(`data-html-ink-wrap="${HTML_INK_MARKER}"`) || source.includes(`data-html-ink-wrap='${HTML_INK_MARKER}'`)) {
    return { html: source, changed: false, warnings: [...warnings, '这个文件已经带有书写层，没有重复注入。'] }
  }

  const sourceHash = String(options.sourceHash || computeSourceHash(source))
  const documentId = normalizeDocumentId(options.documentId || options.title || 'lesson')
  const config = {
    schemaVersion: HTML_INK_SCHEMA_VERSION,
    documentId,
    sourceHash,
    title: String(options.title || documentId).slice(0, 160),
    pageSelector: typeof options.pageSelector === 'string' ? options.pageSelector.slice(0, 240) : '',
  }
  const state = {
    schemaVersion: HTML_INK_SCHEMA_VERSION,
    documentId,
    sourceHash,
    updatedAt: null,
    pages: {},
  }
  const payload = buildRuntimePayload(config, state)
  const output = /<\/body\s*>/i.test(source)
    ? source.replace(/<\/body\s*>/i, `${payload}</body>`)
    : `${source}${payload}`
  return { html: output, changed: true, warnings, config }
}
