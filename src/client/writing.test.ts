import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compound, compoundIn, pagesOf, root, string, stringIn } from '../protocol/nbt.ts'
import { pagesIn } from '../state/book.ts'
import { joined } from '../../test/support/fake.ts'

test('a sign that the server has opened closes with a text on the open side, or with what was there', () => {
  const { client, client: { writing, state }, connection } = joined('1.26.70'), position = { x: 1, y: 100, z: 2 }
  const texts = () => connection.sent.splice(0).flatMap(p => p.name === 'block_entity_data' ? [['FrontText', 'BackText'].map(side => stringIn(compoundIn(p.params.nbt.value[side])?.['Text']))] : [])
  const open = (front: boolean) => { connection.receive('open_sign', { position, is_front: front }) }
  assert.throws(() => { writing.sign('x') }, /No sign is open/)
  connection.receive('block_entity_data', { position, nbt: root({ FrontText: compound({ Text: string('old') }), id: string('Sign') }) })
  open(true)
  client.step()
  writing.sign()
  assert.deepEqual([texts(), state.screen.sign], [[['old', undefined]], undefined])
  open(true)
  client.step()
  writing.sign('new')
  assert.deepEqual(texts(), [['new', undefined]])
  open(false)
  client.step()
  writing.sign()
  assert.deepEqual(texts(), [['old', '']])
})

/** A client with this in its hand; `said` gives what it has sent of the book since the last time. */
function reading (name: string, pages?: string[]) {
  const { client, connection } = joined('1.26.70', {}, ['writable_book', 'written_book']), { inventory } = client.state
  inventory.apply([['inventory 0', { name, count: 1, metadata: 0, stackId: 1, ...(pages && { nbt: root({ pages: pagesOf(pages) }) }) }]])
  connection.sent.length = 0
  const said = () => connection.sent.splice(0).flatMap(({ name: packet, params }) => {
    if (packet === 'book_edit' && 'inventory_slot' in params) { const { slot: _slot, inventory_slot: _named, type, ...what } = params as Record<string, unknown>; return [[type, ...Object.values(what)].join(' ')] }
    if (packet !== 'inventory_transaction') return []
    const { legacy, actions = [] } = (params as { transaction: { legacy: { legacy_request_id: number }, actions?: Array<{ source_type: string }> } }).transaction
    return [`${legacy.legacy_request_id}: ${actions.map(({ source_type: source }) => source).join(' ')}`]
  })
  const book = () => { const item = inventory.slots.get('inventory 0')!; return [item.name, ...pagesIn(item)] }
  return { client, connection, writing: client.writing, said, book }
}
const CHANGED = '0: container creative creative'

test('a new book gets its pages with the first use, and only then', () => {
  const { client, said, book } = reading('writable_book')
  client.internals.interaction.useItem()
  assert.deepEqual([said(), book()], [['replace_page 0  ', 'replace_page 1  ', '-4: container'], ['writable_book']])
  client.internals.interaction.useItem()
  assert.deepEqual(said(), ['0: '])
})

test('pages are written, added, swapped and deleted; the book is told of when they have changed', () => {
  const { writing, said, book } = reading('writable_book', [])
  writing.page(0, 'one')
  writing.page(0, 'one')
  assert.deepEqual(said(), [CHANGED, 'replace_page 0 one ', 'replace_page 0 one '])
  writing.page(2, '')
  assert.deepEqual([said(), book()], [[CHANGED, 'replace_page 2  '], ['writable_book', 'one', '', '']])
  writing.addPage(4)
  assert.deepEqual([said(), book()], [[CHANGED, 'add_page 4  '], ['writable_book', 'one', '', '', '', '']])
  writing.swapPages(4, 5)
  assert.deepEqual(said(), ['swap_pages 4 5'], 'there is no page 5')
  writing.swapPages(0, 1)
  writing.deletePage(0)
  assert.deepEqual([said(), book()], [[CHANGED, 'swap_pages 0 1', CHANGED, 'delete_page 0'], ['writable_book', 'one', '', '', '']])
})

test('a book is signed with the Xbox user id of the player, who is in the list before the world starts', () => {
  const { client, connection, writing, said, book } = reading('writable_book', ['one'])
  writing.signBook('Mine')
  assert.deepEqual([said(), book()], [['-4: container creative creative', 'sign Mine Author Unknown '], ['written_book', 'one']])
  assert.throws(() => { writing.page(0, 'x') }, /No book to write in/)
  const other = reading('writable_book', ['one'])
  other.connection.receive('player_list', { records: [undefined, { uuid: 'x' }, { uuid: 'a', entity_unique_id: 1n, username: 'A', xbox_user_id: '42' }, { uuid: 'b', entity_unique_id: 2n, xbox_user_id: '43' }] })
  other.said()
  other.writing.signBook('Mine', 'Me')
  assert.equal(other.said().at(-1), 'sign Mine Me 42')
  assert.deepEqual(Object.keys(other.client.state.inventory.slots.get('inventory 0')!.nbt!.value), ['author', 'generation', 'pages', 'title', 'xuid'])
  connection.receive('player_list', { records: { type: 'add', records_count: 1, records: [{ uuid: 'a', entity_unique_id: 1, username: 'A', xbox_user_id: '44' }, { uuid: 'c', entity_unique_id: 3, xbox_user_id: '' }] } })
  assert.deepEqual([...client.state.listed.values()].map(({ xuid }) => xuid), ['44'])
})
