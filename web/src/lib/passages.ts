import type { Book, Mark } from './books'
export const voices = {
  Chinese: 'cmn-CN-Wavenet-A',
  English: 'en-US-Wavenet-F',
} as const
// 240 Unicode scalars are at most 960 UTF-8 bytes, including supplementary Han.
export function splitPassage(text: string) {
  const chars = Array.from(text)
  const parts: string[] = []
  for (let start = 0; start < chars.length;) {
    let end = Math.min(start + 240, chars.length)
    if (end < chars.length) {
      for (let i = end - 1; i > start + 90; i--) {
        if (/[。！？.!?；;，,\s]/u.test(chars[i])) {
          end = i + 1
          break
        }
      }
    }
    const part = chars.slice(start, end).join('').trim()
    if (part) parts.push(part)
    start = end
  }
  return parts
}
export function* passages(book: Book, start: Mark) {
  for (let chapter = start.chapter; chapter < book.chapters.length; chapter++) {
    const paragraphs = book.chapters[chapter].paragraphs
    for (
      let paragraph = chapter === start.chapter ? start.paragraph : 0;
      paragraph < paragraphs.length;
      paragraph++
    ) {
      const parts = splitPassage(paragraphs[paragraph])
      const first = chapter === start.chapter && paragraph === start.paragraph
      for (let part = first ? start.part : 0; part < parts.length; part++) {
        yield {
          text: parts[part],
          chapter,
          paragraph,
          part,
          seconds: first && part === start.part ? start.seconds : 0,
        }
      }
    }
  }
}
