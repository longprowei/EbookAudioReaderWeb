import { parseBookText } from './bookText'

export interface Chapter {
  title: string | null
  paragraphs: string[]
}
export interface Book {
  id: string
  title: string
  subtitle: string
  chapters: Chapter[]
  added: number
  language: 'Chinese' | 'English'
  // Books saved before EPUB support have no format field and are TXT.
  format?: 'txt' | 'epub'
  author?: string
  coverImage?: { bytes: ArrayBuffer; mime: string }
  encoding?: string
  cover: number
  sample: boolean
}
export type Mark = {
  chapter: number
  paragraph: number
  part: number
  seconds: number
}
export const beginning: Mark = { chapter: 0, paragraph: 0, part: 0, seconds: 0 }

function score(text: string) {
  const count = (pattern: RegExp) => text.match(pattern)?.length ?? 0
  return (
    count(/[\u3400-\u9fff]/g) * 4 +
    count(/[a-zA-Z0-9]/g) +
    count(/[，。！？；：、“”‘’《》（）,.!?;:'"()\s-]/g) -
    count(/\uFFFD/g) * 100 -
    count(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g) * 25
  )
}

export function decodeTxt(bytes: Uint8Array, override = 'auto') {
  const decode = (encoding: string, fatal = false) =>
    new TextDecoder(encoding, { fatal }).decode(bytes)
  if (override !== 'auto') return { text: decode(override), encoding: override }
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)
    return { text: decode('utf-8'), encoding: 'utf-8-bom' }
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return { text: decode('utf-16le'), encoding: 'utf-16le-bom' }
  try {
    return { text: decode('utf-8', true), encoding: 'utf-8' }
  } catch {
    return ['gb18030', 'big5', 'utf-16le']
      .map((encoding) => {
        const text = decode(encoding)
        return { encoding, text, score: score(text) }
      })
      .sort((a, b) => b.score - a.score)[0]
  }
}

export function bookDetails(book: Book) {
  if (book.format === 'epub') return book.author || ''
  return book.subtitle || book.encoding?.toUpperCase() || ''
}

export function sectionCount(book: Book) {
  const unit = book.format === 'epub' ? 'section' : 'chapter'
  const count = book.chapters.length
  return count + ' ' + unit + (count === 1 ? '' : 's')
}

export function newBook(
  title: string,
  chapters: Chapter[],
  language: Book['language'],
): Book {
  return {
    id: crypto.randomUUID(),
    title,
    subtitle: '',
    chapters,
    added: Date.now(),
    language,
    sample: false,
    cover: Array.from(title).reduce((sum, c) => sum + c.codePointAt(0)!, 0) % 3,
  }
}

export function makeBook(title: string, text: string, encoding: string): Book {
  const chapters = parseBookText(text).map((c) => ({
    title: c.title,
    paragraphs: c.text.split(/\n+/).filter((s) => s.trim()),
  }))
  if (!chapters.length) throw new Error('This TXT file is empty.')
  const language = /\p{Script=Han}/u.test(text.slice(0, 5000))
    ? 'Chinese'
    : 'English'
  return { ...newBook(title, chapters, language), format: 'txt', encoding }
}
export async function importTxt(file: File, encoding: string) {
  if (!/\.txt$/i.test(file.name)) throw new Error('Please choose a .txt file.')
  const decoded = decodeTxt(new Uint8Array(await file.arrayBuffer()), encoding)
  return makeBook(
    file.name.replace(/\.txt$/i, '').trim() || 'Untitled book',
    decoded.text,
    decoded.encoding,
  )
}
