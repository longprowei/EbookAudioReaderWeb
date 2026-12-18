import { importTxt, type Book } from './books'

// Keep ZIP expansion and markup parsing off the reader's main thread. Each
// import gets an isolated worker so its temporary memory can be released at once.
export async function importBook(file: File, encoding: string): Promise<Book> {
  if (/\.txt$/i.test(file.name)) return importTxt(file, encoding)
  if (!/\.epub$/i.test(file.name))
    throw new Error('Choose a .txt or .epub file.')

  const worker = new Worker(new URL('./epub/worker.ts', import.meta.url), {
    type: 'module',
  })
  try {
    return await new Promise<Book>((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        if (data.error) reject(new Error(data.error))
        else resolve(data.book)
      }
      worker.onerror = () =>
        reject(new Error('Could not open this EPUB. Try reloading the reader.'))
      worker.postMessage(file)
    })
  } finally {
    worker.terminate()
  }
}
