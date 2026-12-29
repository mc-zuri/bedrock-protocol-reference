// The pages of a book, which are in its NBT.
import type { Item } from '../protocol/items.ts'
import { compoundsIn, int, pagesOf, root, string, stringIn, type Tagged } from '../protocol/nbt.ts'

/** A book that has never been open: it gets its pages with the first use. */
export const isNewBook = (item: Item | undefined): boolean => item?.name === 'writable_book' && !item.nbt?.value['pages']

export const pagesOfBook = (tags: Tagged | undefined): string[] => compoundsIn(tags?.['pages']).map(({ text }) => stringIn(text) ?? '')
export const pagesIn = (book: Item): string[] => pagesOfBook(book.nbt?.value)

export const withPages = (book: Item, pages: string[]): Item => ({ ...book, nbt: root({ ...book.nbt?.value, pages: pagesOf(pages) }) })

/** The pages up to one that is written on exist too. */
export const padded = (pages: string[], count: number): string[] => [...pages, ...Array.from({ length: Math.max(0, count - pages.length) }, () => '')]

/** The tags are in the order of their names, as in the vanilla client. */
export function signed (book: Item, { title, author, xuid }: { title: string, author: string, xuid: string }): Item {
  const tags = { ...book.nbt?.value, author: string(author), generation: int(0), pages: pagesOf(pagesIn(book)), title: string(title), xuid: string(xuid) }
  return { ...book, name: 'written_book', nbt: root(Object.fromEntries(Object.entries(tags).sort(([a], [b]) => a < b ? -1 : 1))) }
}
