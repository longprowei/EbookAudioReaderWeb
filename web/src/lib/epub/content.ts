import { Parser } from 'htmlparser2'
import { isHeading } from '../bookText'
import type { Chapter } from '../books'
import { EpubError } from './archive'

const excluded = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'nav',
  'svg',
  'math',
  'iframe',
  'object',
  'audio',
  'video',
  'canvas',
  'form',
  'rt',
  'rp',
])
const blocks = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'br',
  'dd',
  'div',
  'dt',
  'figcaption',
  'figure',
  'footer',
  'header',
  'hr',
  'li',
  'main',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'td',
  'th',
  'tr',
  'ul',
  'h4',
  'h5',
  'h6',
])

function clean(text: string) {
  // Source wrapping between Han characters should not insert a space.
  return text
    .replace(
      /([\p{Script=Han}，。！？、；：」』])[ \t]*[\r\n]+[ \t]*(?=[\p{Script=Han}「『])/gu,
      '$1',
    )
    .replace(/[ \t\r\n\f\u00a0]+/g, ' ')
    .trim()
}

// Parse into text only. No document node, embedded URL or publisher script is
// passed to the browser's renderer. TOC targets can be wrappers or inline anchors.
export function readChapters(source: string, targets: Map<string, string>) {
  const chapters: Chapter[] = []
  let section: Chapter = { title: targets.get('') ?? null, paragraphs: [] }
  let buffer = ''
  let heading = ''
  let inBody = false
  let depth = 0
  let hiddenDepth = 0
  let paragraphCount = 0

  function start(title: string) {
    if (section.paragraphs.length) chapters.push(section)
    section = { title, paragraphs: [] }
  }

  function flush() {
    const indent = buffer.match(/^[ \t\r\n]*(　+)/)?.[1] ?? ''
    const raw = buffer.trim()
    buffer = ''
    if (!raw) return
    const text = clean(raw)
    if (heading && text.length <= 120) {
      if (!section.title || section.paragraphs.length) start(text)
      return
    }
    // Some text-derived EPUBs put a heading and the opening prose in one <p>.
    const newline = raw.search(/[\r\n]/)
    const first = newline < 0 ? raw : raw.slice(0, newline).trim()
    const chapterLine = /^第/.test(first) && isHeading(first)
    const englishHeading =
      !targets.size &&
      newline < 0 &&
      /^(?:chapter|part|book|volume)\s/i.test(first) &&
      (isHeading(first) ||
        /^(?:chapter|part|book|volume)\s+(?:[ivxlcdm]+|\d+)\.$/i.test(first))
    if (chapterLine || englishHeading) {
      start(first)
      if (newline >= 0) section.paragraphs.push(clean(raw.slice(newline)))
    } else if (text !== section.title || section.paragraphs.length) {
      section.paragraphs.push(indent + text)
    }
    if (++paragraphCount > 100000 || chapters.length > 4096) {
      throw new EpubError(
        'This EPUB contains too many sections to open safely.',
      )
    }
  }

  const parser = new Parser(
    {
      onopentag(name, attrs) {
        if (++depth > 256)
          throw new EpubError('This EPUB has excessively nested markup.')
        if (name === 'body') inBody = true
        if (!inBody || hiddenDepth) return
        if (
          excluded.has(name) ||
          'hidden' in attrs ||
          attrs['aria-hidden'] === 'true' ||
          /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(
            attrs.style ?? '',
          ) ||
          /\b(?:toc|page-list|landmarks|pagebreak)\b/.test(
            attrs['epub:type'] ?? '',
          )
        ) {
          hiddenDepth = depth
          return
        }
        const label = targets.get(attrs.id || attrs.name)
        const isHeadingTag = /^h[1-3]$/.test(name)
        if (heading && name === 'br') {
          buffer += ' '
          return
        }
        if (label || isHeadingTag || blocks.has(name)) flush()
        if (label) start(label)
        if (isHeadingTag) heading = name
      },
      ontext(text) {
        if (inBody && !hiddenDepth) buffer += text
      },
      onclosetag(name) {
        if (hiddenDepth === depth) hiddenDepth = 0
        else if (inBody && !hiddenDepth) {
          if (name === heading || blocks.has(name) || name === 'body') flush()
          if (name === heading) heading = ''
          if (name === 'body') inBody = false
        }
        depth--
      },
    },
    { recognizeSelfClosing: true },
  )
  parser.end(source)
  if (section.paragraphs.length) chapters.push(section)
  return chapters
}
