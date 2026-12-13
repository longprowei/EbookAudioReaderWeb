import { openDB, type DBSchema } from 'idb'
import type { Book, Mark } from './books'
import { starterBooks } from './samples'

interface Library extends DBSchema {
  books: { key: string; value: Book }
  marks: { key: string; value: Mark }
  settings: { key: string; value: string }
  audio: { key: string[]; value: ArrayBuffer | Blob }
}
const db = openDB<Library>('folio-library', 1, {
  upgrade(store) {
    store.createObjectStore('books', { keyPath: 'id' })
    store.createObjectStore('marks')
    store.createObjectStore('settings')
    store.createObjectStore('audio')
  },
})
export async function loadBooks() {
  const tx = (await db).transaction(['books', 'settings'], 'readwrite')
  if (!(await tx.objectStore('settings').get('initialized'))) {
    for (const book of starterBooks()) await tx.objectStore('books').add(book)
    await tx.objectStore('settings').put('yes', 'initialized')
  }
  const books = await tx.objectStore('books').getAll()
  await tx.done
  return books.sort((a, b) => b.added - a.added)
}
export const saveBook = async (book: Book) => (await db).put('books', book)
export const mark = async (id: string, kind: 'read' | 'listen') =>
  (await db).get('marks', id + kind)
export const setMark = async (id: string, kind: 'read' | 'listen', pos: Mark) =>
  (await db).put('marks', pos, id + kind)
export const setting = async (key: string) => (await db).get('settings', key)
export const setSetting = async (key: string, value: string) =>
  (await db).put('settings', value, key)
export const cached = async (key: string[]) => (await db).get('audio', key)
export const cache = async (key: string[], audio: ArrayBuffer) =>
  (await db).put('audio', audio, key)
