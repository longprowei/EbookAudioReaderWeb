import { DomUtils, parseDocument } from 'htmlparser2'
import { newBook, type Book, type Chapter } from '../books'
import { EpubArchive, EpubError, invalidEpub, resolveRef } from './archive'
import { readChapters } from './content'

type Node = Parameters<typeof DomUtils.textContent>[0]
type Parent = Parameters<typeof DomUtils.findAll>[1]
type Navigation = Map<string, Map<string, string>>
interface Resource {
  path: string
  media: string
  properties: string[]
}

function elements(root: Parent, name: string) {
  return DomUtils.findAll(
    (el) => el.name.split(':').pop()?.toLowerCase() === name,
    root,
  )
}

function label(node?: Node | null) {
  return node ? DomUtils.textContent(node).replace(/\s+/g, ' ').trim() : ''
}

async function xml(archive: EpubArchive, path: string) {
  const source = await archive.text(path, 1024 * 1024)
  if ((source.match(/</g)?.length ?? 0) > 50000) {
    throw new EpubError('This EPUB has too many metadata entries.')
  }
  return parseDocument(source, { xmlMode: true })
}

async function navigation(archive: EpubArchive, item?: Resource) {
  const result: Navigation = new Map()
  if (!item || !archive.has(item.path)) return result
  const navPath = item.path
  const doc = await xml(archive, navPath)
  function add(href: string | undefined, title: string) {
    if (!href || !title) return
    const target = resolveRef(navPath, href)
    if (!target) return
    const anchors = result.get(target.path) ?? new Map<string, string>()
    if (!anchors.has(target.fragment)) anchors.set(target.fragment, title)
    result.set(target.path, anchors)
  }
  const navs = elements(doc, 'nav')
  const toc =
    navs.find(
      (el) =>
        el.attribs['epub:type']?.split(/\s+/).includes('toc') ||
        el.attribs.role === 'doc-toc',
    ) ?? navs[0]
  if (toc) {
    for (const anchor of elements(toc, 'a'))
      add(anchor.attribs.href, label(anchor))
  } else {
    for (const point of elements(doc, 'navpoint')) {
      const children = DomUtils.getChildren(point)
      const content = DomUtils.findOne(
        (el) => el.name.toLowerCase().endsWith('content'),
        children,
        false,
      )
      const title = DomUtils.findOne(
        (el) => el.name.toLowerCase().endsWith('navlabel'),
        children,
        false,
      )
      add(content?.attribs.src, label(title))
    }
  }
  return result
}

async function readCover(
  archive: EpubArchive,
  items: Resource[],
  cover?: Resource,
): Promise<Book['coverImage']> {
  // EPUB 2 guide entries often point to a wrapper page around the cover.
  if (
    cover &&
    ['application/xhtml+xml', 'text/html', 'image/svg+xml'].includes(
      cover.media,
    ) &&
    archive.has(cover.path)
  ) {
    const doc = await xml(archive, cover.path)
    const image = elements(doc, 'img')[0] ?? elements(doc, 'image')[0]
    const src =
      image?.attribs.src || image?.attribs['xlink:href'] || image?.attribs.href
    const ref = src && resolveRef(cover.path, src)
    cover = ref ? items.find((item) => item.path === ref.path) : undefined
  }
  if (!cover || !archive.canReadCover(cover.path)) return
  const types = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
  if (!types.includes(cover.media)) return
  const bytes = await archive.bytes(cover.path, 5 * 1024 * 1024)
  // Only local raster images, never publisher HTML or SVG.
  const mime =
    bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      ? 'image/jpeg'
      : bytes[0] === 137 &&
          bytes[1] === 80 &&
          bytes[2] === 78 &&
          bytes[3] === 71
        ? 'image/png'
        : String.fromCharCode(...bytes.slice(0, 3)) === 'GIF'
          ? 'image/gif'
          : String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
            ? 'image/webp'
            : ''
  if (mime === cover.media) return { bytes: bytes.buffer, mime }
}

async function extract(archive: EpubArchive, filename: string) {
  await archive.index()
  const container = await xml(archive, 'META-INF/container.xml')
  const root = elements(container, 'rootfile')[0]?.attribs['full-path']
  if (!root) throw new EpubError('This EPUB is missing its package document.')
  const path = resolveRef('', root)?.path
  if (!path) throw new EpubError('This EPUB has an invalid package path.')
  const doc = await xml(archive, path)
  const metadata = elements(doc, 'metadata')[0]
  const spine = elements(doc, 'spine')[0]
  const manifest = elements(doc, 'manifest')[0]
  if (!spine || !manifest)
    throw new EpubError('This EPUB has no reading order.')

  const resources = new Map<string, Resource>()
  for (const { attribs } of elements(manifest, 'item')) {
    if (!attribs.id || !attribs.href) continue
    const ref = resolveRef(path, attribs.href)
    if (ref)
      resources.set(attribs.id, {
        path: ref.path,
        media: attribs['media-type'] ?? '',
        properties: (attribs.properties ?? '').split(/\s+/),
      })
  }
  const items = Array.from(resources.values())
  if (archive.has('META-INF/encryption.xml')) {
    const encryption = await xml(archive, 'META-INF/encryption.xml')
    const methods = elements(encryption, 'encryptionmethod')
    // Font obfuscation is harmless here because publisher fonts are never read.
    if (
      !methods.length ||
      methods.some(
        (el) =>
          ![
            'http://www.idpf.org/2008/embedding',
            'http://ns.adobe.com/pdf/enc#RC',
          ].includes(el.attribs.Algorithm),
      )
    ) {
      throw new EpubError('This book is encrypted. Choose a DRM-free EPUB.')
    }
  }
  const nav = items.find((item) => item.properties.includes('nav'))
  const ncx =
    resources.get(spine.attribs.toc) ??
    items.find((item) => item.media === 'application/x-dtbncx+xml')
  let toc = await navigation(archive, nav)
  if (!toc.size) toc = await navigation(archive, ncx)

  const chapters: Chapter[] = []
  let paragraphCount = 0
  for (const { attribs } of elements(spine, 'itemref')) {
    if (attribs.linear === 'no') continue
    const item = resources.get(attribs.idref)
    if (!item) throw new EpubError('A chapter is missing from this EPUB.')
    if (!['application/xhtml+xml', 'text/html'].includes(item.media)) continue
    const sections = readChapters(
      await archive.text(item.path),
      toc.get(item.path) ?? new Map(),
    )
    for (const section of sections) {
      paragraphCount += section.paragraphs.length
      if (paragraphCount > 150000 || chapters.length >= 4096) {
        throw new EpubError(
          'This book contains too many chapters or paragraphs.',
        )
      }
      // A spine file can break in the middle of a chapter, especially in long novels.
      const previous = chapters.at(-1)
      if (!section.title && previous && previous.title && sections.length > 1) {
        for (const paragraph of section.paragraphs)
          previous.paragraphs.push(paragraph)
      } else {
        if (!section.title && previous)
          section.title = 'Section ' + (chapters.length + 1)
        chapters.push(section)
      }
    }
  }
  if (!chapters.length)
    throw new EpubError('No readable text found. Choose a text-based EPUB.')

  const title =
    (metadata && label(elements(metadata, 'title')[0])) ||
    filename.replace(/\.epub$/i, '').trim() ||
    'Untitled book'
  const author = metadata
    ? elements(metadata, 'creator').map(label).filter(Boolean).join(', ')
    : ''
  const languageTag = metadata && label(elements(metadata, 'language')[0])
  const language = /^(zh|cmn)(?:[-_]|$)/i.test(languageTag)
    ? 'Chinese'
    : /^en\b/i.test(languageTag)
      ? 'English'
      : chapters.some((c) =>
            c.paragraphs.some((p) => /\p{Script=Han}/u.test(p)),
          )
        ? 'Chinese'
        : 'English'
  const legacyId =
    metadata &&
    elements(metadata, 'meta').find((el) => el.attribs.name === 'cover')
      ?.attribs.content
  const guideHref = elements(doc, 'reference').find(
    (el) => el.attribs.type === 'cover',
  )?.attribs.href
  const guidePath = guideHref && resolveRef(path, guideHref)?.path
  const cover =
    items.find((item) => item.properties.includes('cover-image')) ??
    resources.get(legacyId ?? 'cover') ??
    items.find((item) => item.path === guidePath) ??
    items.find((item) =>
      /(?:^|\/)cover\.(?:jpe?g|png|gif|webp)$/i.test(item.path),
    )
  return {
    ...newBook(title, chapters, language),
    format: 'epub' as const,
    author,
    coverImage: await readCover(archive, items, cover),
  }
}

export async function importEpub(file: File): Promise<Book> {
  const archive = new EpubArchive(file)
  try {
    return await extract(archive, file.name)
  } catch (error) {
    throw invalidEpub(error)
  } finally {
    await archive.close()
  }
}
