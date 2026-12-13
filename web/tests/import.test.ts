import test from 'node:test'
import assert from 'node:assert/strict'
import iconv from 'iconv-lite'
import { importTxt, beginning, type Book } from '../src/lib/books'
import { passages, splitPassage } from '../src/lib/passages'

for (const [encoding, title, body] of [
  ['utf8', 'Chapter 1', 'Hello, world.'],
  ['gbk', '第一章 旅程开始', '这是一本简体中文的书。'],
  ['gb18030', '第一章 旅程开始', '这是一本简体中文的书。𠀀'],
  ['big5', '第一章 旅程開始', '這是一本繁體中文的書。'],
  ['utf16-le', '第一章', '夜雨。'],
])
  test('imports a TXT file encoded as ' + encoding, async () => {
    const bytes = iconv.encode(title + '\r\n\r\n\r\n' + body, encoding, {
      addBOM: encoding === 'utf16-le',
    })
    const book = await importTxt(new File([bytes], 'My Book.TXT'), 'auto')
    assert.equal(book.title, 'My Book')
    assert.deepEqual(book.chapters, [{ title, paragraphs: [body] }])
  })
test('reject invalid or blank imports', async () => {
  await assert.rejects(
    importTxt(new File(['hello'], 'x.epub'), 'auto'),
    /choose a .txt/i,
  )
  await assert.rejects(
    importTxt(new File(['  \n '], 'x.txt'), 'auto'),
    /empty/i,
  )
})
test('long passages fit UTF-8 byte budget and keep supplementary characters', () => {
  const text = '𠀀'.repeat(1999) + '。天地。'
  const parts = splitPassage(text)
  assert.equal(parts.join(''), text)
  assert.ok(parts.every((p) => new TextEncoder().encode(p).length <= 960))
})
test('resume within a paragraph and advance across an empty chapter', () => {
  const book = {
    chapters: [
      { paragraphs: ['𠀀'.repeat(300)] },
      { paragraphs: [] },
      { paragraphs: ['末。'] },
    ],
  } as Book
  const result = Array.from(
    passages(book, { ...beginning, part: 1, seconds: 2 }),
  )
  assert.deepEqual(
    result.map((s) => [
      s.chapter,
      s.paragraph,
      s.part,
      s.seconds,
      s.text.length,
    ]),
    [
      [0, 0, 1, 2, 120],
      [2, 0, 0, 0, 2],
    ],
  )
})
