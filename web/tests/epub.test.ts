import assert from 'node:assert/strict'
import test from 'node:test'
import { importEpub } from '../src/lib/epub/import'
import { makeEpub, novel } from './epubFixture'

for (const version of [2, 3] as const) {
  test(
    'EPUB ' +
      version +
      ' uses spine order, anchored TOC entries and local cover',
    async () => {
      const book = await importEpub(await makeEpub(novel(version)))
      assert.equal(book.format, 'epub')
      assert.equal(book.author, 'Test Author')
      assert.equal(book.coverImage?.mime, 'image/png')
      assert.equal(book.title, version === 3 ? '四季' : 'Seasons')
      assert.equal(book.language, version === 3 ? 'Chinese' : 'English')
      assert.deepEqual(book.chapters, [
        {
          title: version === 3 ? '第一章 春天' : 'First',
          paragraphs: [
            version === 3 ? '春風吹來。' : 'The spring breeze & rain.',
          ],
        },
        {
          title: version === 3 ? '第二章 夏天' : 'Second',
          paragraphs: [version === 3 ? '夏日的陽光。' : 'Summer sunshine.'],
        },
        { title: 'Finale', paragraphs: ['The end.'] },
      ])
    },
  )
}

test('missing metadata, no navigation, and chapter headings embedded in Chinese paragraphs', async () => {
  const book = await importEpub(
    await makeEpub({
      'OPS/book.opf':
        '<package><manifest><item id="x" href="text.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="x"/></spine></package>',
      'OPS/text.xhtml':
        '<html><body><p>序文。</p><p>第一回　山路\n树下有一口井。</p><h5>这一段是正文。</h5><p>第二回 夜色</p><p>月亮升起。</p></body></html>',
    }),
  )
  assert.equal(book.title, 'Test book')
  assert.equal(book.language, 'Chinese')
  assert.equal(book.coverImage, undefined)
  assert.deepEqual(book.chapters, [
    { title: null, paragraphs: ['序文。'] },
    { title: '第一回　山路', paragraphs: ['树下有一口井。', '这一段是正文。'] },
    { title: '第二回 夜色', paragraphs: ['月亮升起。'] },
  ])
})

test('reject corrupt, encrypted, external, missing, image-only and oversized book content', async () => {
  await assert.rejects(importEpub(new File(['broken'], 'x.epub')), /damaged/)
  const src = novel(3)
  await assert.rejects(
    importEpub(
      await makeEpub({
        ...src,
        'META-INF/encryption.xml':
          '<encryption><EncryptionMethod Algorithm="aes"/></encryption>',
      }),
    ),
    /DRM-free/,
  )
  for (const ref of [
    'https://example.invalid/file',
    '../../outside.xhtml',
    'absent.xhtml',
  ]) {
    await assert.rejects(
      importEpub(
        await makeEpub({
          ...src,
          'OPS/book.opf': src['OPS/book.opf'].replace('last.xhtml', ref),
        }),
      ),
      /missing|incomplete/,
    )
  }
  const images = '<html><body><img src="front.png"/></body></html>'
  await assert.rejects(
    importEpub(
      await makeEpub({
        ...src,
        'OPS/last.xhtml': images,
        'OPS/Text/a b.xhtml': images,
      }),
    ),
    /No readable text/,
  )
  await assert.rejects(
    importEpub(
      await makeEpub({
        ...src,
        'OPS/last.xhtml': ' '.repeat(6 * 1024 * 1024 + 1),
      }),
    ),
    /too large/,
  )
})

test('EPUB 2 guide cover, obfuscated fonts and usable text without a TOC', async () => {
  const files = novel(2)
  const book = await importEpub(
    await makeEpub({
      ...files,
      'OPS/book.opf': files['OPS/book.opf']
        .replace('<meta name="cover" content="art"/>', '')
        .replace(
          '</manifest>',
          '<item id="jacket" href="Text/jacket.xhtml" media-type="application/xhtml+xml"/></manifest>',
        )
        .replace(
          '</package>',
          '<guide><reference type="cover" href="Text/jacket.xhtml"/></guide></package>',
        ),
      'META-INF/encryption.xml':
        '<encryption><EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/></encryption>',
      'OPS/Text/jacket.xhtml':
        '<html><body><svg><image xlink:href="../front.png"/></svg></body></html>',
      'OPS/Nav/contents.xml': '<ncx/>',
      'OPS/Text/a b.xhtml':
        '<html><body><p>CHAPTER I.</p><p>Chapter 1 is my favourite.</p><p>　　天下。</p></body></html>',
    }),
  )
  assert.equal(book.coverImage?.mime, 'image/png')
  assert.deepEqual(book.chapters[0], {
    title: 'CHAPTER I.',
    paragraphs: ['Chapter 1 is my favourite.', '　　天下。'],
  })
})
