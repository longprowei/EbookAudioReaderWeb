import { importEpub } from './import'
import { invalidEpub } from './archive'

self.onmessage = async (event: MessageEvent<File>) => {
  try {
    const book = await importEpub(event.data)
    self.postMessage(
      { book },
      { transfer: book.coverImage ? [book.coverImage.bytes] : [] },
    )
  } catch (error) {
    self.postMessage({ error: invalidEpub(error).message })
  }
}
