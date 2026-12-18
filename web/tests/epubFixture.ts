import {
  BlobReader,
  BlobWriter,
  TextReader,
  ZipWriter,
} from '@zip.js/zip.js/index-native.js'

export async function makeEpub(files: Record<string, string | Blob>) {
  const writer = new ZipWriter(new BlobWriter('application/epub+zip'), {
    useWebWorkers: false,
  })
  await writer.add('mimetype', new TextReader('application/epub+zip'), {
    level: 0,
  })
  await writer.add(
    'META-INF/container.xml',
    new TextReader(
      '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>',
    ),
  )
  for (const [name, data] of Object.entries(files)) {
    await writer.add(
      name,
      typeof data === 'string' ? new TextReader(data) : new BlobReader(data),
    )
  }
  return new File([await writer.close()], 'Test book.epub', {
    type: 'application/epub+zip',
  })
}

export function novel(version: 2 | 3) {
  const chinese = version === 3
  const image = new Blob([
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
  ])
  const toc = chinese
    ? '<nav epub:type="toc"><ol><li><a href="../Text/a%20b.xhtml#one">第一章 春天</a></li><li><a href="../Text/a%20b.xhtml#two">第二章 夏天</a></li></ol></nav>'
    : '<ncx><navMap><navPoint><navLabel><text>First</text></navLabel><content src="../Text/a%20b.xhtml#one"/><navPoint><navLabel><text>Second</text></navLabel><content src="../Text/a%20b.xhtml#two"/></navPoint></navPoint></navMap></ncx>'
  return {
    'OPS/book.opf': `<package version="${version}.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
      <metadata><dc:title>${chinese ? '四季' : 'Seasons'}</dc:title><dc:language>${chinese ? 'zh-Hant' : 'en-US'}</dc:language>
        <dc:creator>Test Author</dc:creator>${chinese ? '' : '<meta name="cover" content="art"/>'}</metadata>
      <manifest>
        <item id="last" href="last.xhtml" media-type="application/xhtml+xml"/>
        <item id="extra" href="extra.xhtml" media-type="application/xhtml+xml"/>
        <item id="art" href="front.png" media-type="image/png" ${chinese ? 'properties="cover-image"' : ''}/>
        <item id="contents" href="Nav/contents.xml" ${chinese ? 'properties="nav" media-type="application/xhtml+xml"' : 'media-type="application/x-dtbncx+xml"'}/>
        <item id="first" href="Text/a%20b.xhtml" media-type="application/xhtml+xml"/>
      </manifest>
      <spine toc="contents"><itemref idref="first"/><itemref idref="extra" linear="no"/><itemref idref="last"/></spine>
    </package>`,
    'OPS/Nav/contents.xml': toc,
    'OPS/front.png': image,
    'OPS/Text/a b.xhtml': `<html><body>
      <section id="one"><h1>Opening</h1>
      <script>fetch('https://example.invalid/test')</script><img src="https://example.invalid/pixel"/>
      <iframe src="https://example.invalid/frame"></iframe><style>p {color: red;}</style>
      <p hidden>hidden paragraph</p><nav>Navigation only</nav>
      <p>${chinese ? '春<em>風</em>\n吹來。' : 'The <em>spring</em>\nbreeze &amp; rain.'}</p></section>
      <h2 id="two">Next</h2><p>${chinese ? '夏日的陽光。' : 'Summer sunshine.'}</p></body></html>`,
    'OPS/extra.xhtml': '<html><body><p>Skip this.</p></body></html>',
    'OPS/last.xhtml':
      '<html><body><h1>Finale</h1><p>The end.</p></body></html>',
  }
}
