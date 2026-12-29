// What the block of a lectern tells of the book on it.
import { compoundIn, numberIn, stringIn } from '../protocol/nbt.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { pagesOfBook } from './book.ts'
import { blockKey, type WorldState } from './world.ts'

export interface Book {
  /** Only a signed book has a title and an author. */
  title?: string | undefined
  author?: string | undefined
  pages: string[]
}

/** The book, and the two pages that are open: 0 are the first two. Undefined without a book. */
export function lecternAt (world: WorldState, position: Vec3 | undefined): { book: Book, opening: number, count: number } | undefined {
  const { book, page, totalPages } = (position && world.blockEntities.get(blockKey(position))?.value) ?? {}, item = compoundIn(book)
  if (!item) return undefined
  const tags = compoundIn(item['tag']), pages = pagesOfBook(tags)
  return { book: { title: stringIn(tags?.['title']), author: stringIn(tags?.['author']), pages }, opening: numberIn(page) ?? 0, count: numberIn(totalPages) ?? pages.length }
}
