import {
  BlobReader,
  Uint8ArrayWriter,
  ZipReader,
  type FileEntry,
} from '@zip.js/zip.js/index-native.js'

export class EpubError extends Error {}
const mib = 1024 * 1024
const tooLarge = 'This EPUB is too large to open safely. Try a smaller edition.'
const encrypted = 'This book is encrypted. Choose a DRM-free EPUB.'
const invalid = 'This EPUB is damaged or incomplete. Try another copy.'

// Resolve references against the containing document, exclusively inside the ZIP.
export function resolveRef(base: string, href: string) {
  const [target, fragment = ''] = href.trim().split('#', 2)
  const path = decodeURIComponent(target.split('?')[0])
  if (/^(?:[a-z][\w+.-]*:|\/)/i.test(path) || /[\\\0]/.test(path)) return null
  const parts = base.split('/')
  if (path) {
    parts.pop()
    for (const part of path.split('/')) {
      if (part === '..') {
        if (!parts.length) return null
        parts.pop()
      } else if (part && part !== '.') parts.push(part)
    }
  }
  return { path: parts.join('/'), fragment: decodeURIComponent(fragment) }
}

export class EpubArchive {
  private entries = new Map<string, FileEntry>()
  private remaining = 32 * mib
  private reader: ZipReader<Blob>

  constructor(file: File) {
    if (file.size > 50 * mib) throw new EpubError(tooLarge)
    this.reader = new ZipReader(new BlobReader(file), {
      useWebWorkers: false,
      checkCrc32: true,
    })
  }

  async index() {
    let count = 0
    for await (const entry of this.reader.getEntriesGenerator()) {
      if (++count > 4096) throw new EpubError(tooLarge)
      if (entry.directory) continue
      if (entry.encrypted) throw new EpubError(encrypted)
      const path = entry.filename
      if (this.entries.has(path) || /(^|\/)\.\.(\/|$)|^\/|[\\\0]/.test(path)) {
        throw new EpubError(invalid)
      }
      this.entries.set(path, entry)
    }
    if (!this.has('META-INF/container.xml')) throw new EpubError(invalid)
    if (
      this.has('mimetype') &&
      (await this.text('mimetype')).trim() !== 'application/epub+zip'
    ) {
      throw new EpubError(invalid)
    }
  }

  has(path: string) {
    return this.entries.has(path)
  }

  canReadCover(path: string) {
    const entry = this.entries.get(path)
    return entry && entry.uncompressedSize <= Math.min(this.remaining, 5 * mib)
  }

  async bytes(path: string, limit = 6 * mib) {
    const entry = this.entries.get(path)
    if (!entry) throw new EpubError(invalid)
    // zip.js enforces the declared output length while streaming and checks CRC.
    // Reserve before decompression, including repeated reads of the same entry.
    if (entry.uncompressedSize > Math.min(this.remaining, limit))
      throw new EpubError(tooLarge)
    this.remaining -= entry.uncompressedSize
    return entry.getData(new Uint8ArrayWriter())
  }

  async text(path: string, limit?: number) {
    const data = await this.bytes(path, limit)
    const encoding =
      data[0] === 0xff && data[1] === 0xfe
        ? 'utf-16le'
        : data[0] === 0xfe && data[1] === 0xff
          ? 'utf-16be'
          : 'utf-8'
    return new TextDecoder(encoding, { fatal: true }).decode(data)
  }

  close() {
    return this.reader.close()
  }
}

export function invalidEpub(error: unknown) {
  return error instanceof EpubError ? error : new EpubError(invalid)
}
