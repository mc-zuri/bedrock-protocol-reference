import assert from 'node:assert/strict'
import { test } from 'node:test'
import { settled } from './clock.ts'
import { compound, int, root } from '../protocol/nbt.ts'
import { blockKey, setBlock } from '../state/world.ts'
import { AT, digging } from '../../test/support/digging.ts'

function lectern (version: string, has: boolean) {
  const all = digging(version), { client: { state } } = all
  setBlock(state.world, AT, state.globals.registry.blocksByName['lectern']!.defaultState!)
  const book = (there: boolean) => { state.world.blockEntities.set(blockKey(AT), root({ page: int(0), ...(there && { book: compound({}) }) })) }
  book(has)
  return { ...all, book }
}

test('a book goes on a lectern with a click', async () => {
  const { client, connection, clock, holds, book } = lectern('1.21.42', false)
  holds('written_book')
  const put = client.player.putBook(AT)
  await settled()
  assert.equal(connection.names().filter(name => name === 'inventory_transaction').length, 1)
  book(true)
  await clock.tick()
  await put
  await assert.rejects(client.player.putBook(AT), { code: 'not_possible', message: /There is a book/ })
})

test('a hit takes it, and leaves the lectern', async () => {
  const { client, clock, said, book, update } = lectern('1.21.42', true)
  const taken = client.player.takeBook(AT)
  await settled()
  await clock.tick(3)
  assert.deepEqual(said(), ['start_break+crack_break', 'abort_break'])
  book(false)
  await clock.tick()
  await taken
  await assert.rejects(client.player.takeBook(AT), { code: 'not_possible', message: /no book/ })
  book(true)
  update(AT, 'air')
  await clock.tick()
  await assert.rejects(client.player.takeBook(AT), { code: 'not_possible', message: /that a hit would leave/ })
  client.state.player.gameMode = 'creative'
  update(AT, 'lectern')
  await clock.tick()
  await assert.rejects(client.player.takeBook(AT), { code: 'not_possible', message: /that a hit would leave/ })
})

test('before 1.20.60 the client opens the book itself', () => {
  for (const [version, has, opens] of [['1.20.50', true, true], ['1.20.50', false, false], ['1.20.61', true, false]] as const) {
    const { client } = lectern(version, has)
    client.player.clickBlock(AT)
    assert.deepEqual(client.state.screen.window?.type, opens ? 'lectern' : undefined, `${version} ${has}`)
  }
})
