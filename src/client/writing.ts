// What the player writes.
import { ActionError } from '../errors.ts'
import type { Client } from './client.ts'
import { addPage, deletePage, replacePage, signBook, swapPages } from '../protocol/codecs/book_edit.ts'
import { changeBook } from '../protocol/codecs/inventory_transaction.ts'
import { signText } from '../protocol/codecs/block_entity_data.ts'
import { compoundIn, stringIn } from '../protocol/nbt.ts'
import type { Item } from '../protocol/items.ts'
import { padded, pagesIn, signed, withPages } from '../state/book.ts'
import { own, slotKey } from '../state/inventory.ts'
import { inHand } from '../state/using.ts'

export class Writing {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  /** Closes the screen of the sign that the server has opened, with a text of up to four lines or with what was there. */
  sign (text?: string): void {
    const { client, client: { state: { screen } } } = this, { sign } = screen, nbt = sign && client.world.blockEntityAt(sign.position)
    if (!nbt) throw new ActionError('not_possible', 'No sign is open')
    const before = stringIn(compoundIn(nbt.value[sign.front ? 'FrontText' : 'BackText'])?.['Text']) ?? ''
    client.send('block_entity_data', signText(sign.position, nbt, sign.front, text ?? before))
    screen.sign = undefined
  }

  /** Writes a page of the book in the hand; the first one is 0. */
  page (page: number, text: string): void {
    this.edit(pages => padded(pages, page + 1).with(page, text))
    this.client.send('book_edit', replacePage(this.slot, page, text))
  }

  /** Puts a new page before one, or at the end. */
  addPage (page: number, text = ''): void {
    this.edit(pages => padded(pages, page).toSpliced(page, 0, text))
    this.client.send('book_edit', addPage(this.slot, page, text))
  }

  deletePage (page: number): void {
    this.edit(pages => pages.toSpliced(page, 1))
    this.client.send('book_edit', deletePage(this.slot, page))
  }

  swapPages (one: number, other: number): void {
    this.edit(pages => { const a = pages[one], b = pages[other]; return a === undefined || b === undefined ? pages : pages.with(one, b).with(other, a) })
    this.client.send('book_edit', swapPages(this.slot, one, other))
  }

  /** Signs the book in the hand: nobody can write in it after that. */
  signBook (title: string, author = 'Author Unknown'): void {
    const { client, client: { state } } = this, before = this.book(), by = { title, author, xuid: state.listed.get(state.player.uniqueId)?.xuid ?? '' }
    client.internals.interaction.tell([{ place: own(this.slot), before, after: signed(before, by) }], told => { client.send('inventory_transaction', changeBook(state.globals, told)) })
    client.send('book_edit', signBook(this.slot, by))
  }

  private get slot () { return this.client.state.player.selected }

  private book (): Item {
    const item = inHand(this.client.state)
    if (item?.name !== 'writable_book') throw new ActionError('not_possible', 'No book to write in is in the hand')
    return item
  }

  /** The server is told of the book only when its pages are others than before. */
  private edit (change: (pages: string[]) => string[]): void {
    const { client, client: { state } } = this, before = this.book(), old = pagesIn(before), pages = change(old), place = own(this.slot)
    if (pages.length === old.length && pages.every((text, i) => text === old[i])) return
    const after = withPages(before, pages)
    client.send('inventory_transaction', changeBook(state.globals, { id: 0, changes: [{ place, before, after }] }))
    state.inventory.apply([[slotKey(place), after]])
  }
}
