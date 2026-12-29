import assert from 'node:assert/strict'
import { test } from 'node:test'
import { settled } from '../client/clock.ts'
import { compound, compounds, int, root, string } from '../protocol/nbt.ts'
import { blockKey } from '../state/world.ts'
import { playing } from '../../test/support/fake.ts'

const AT = { x: 1, y: 100, z: 2 }

function lectern (texts: string[] | undefined) {
  const all = playing('lectern', []), { client, state, connection } = all
  state.screen.window!.position = AT
  const show = (page: number) => {
    const book = texts && compound({ tag: compound({ title: string('T'), pages: compounds(texts.map(text => ({ text: string(text) }))) }) })
    state.world.blockEntities.set(blockKey(AT), root({ page: int(page), totalPages: int(texts?.length ?? 0), book }))
  }
  show(0)
  return { ...all, show, screen: client.screen('lectern'), turns: () => connection.sent.flatMap(p => p.name === 'lectern_update' ? [p.params.page] : []) }
}

test('a book is read, and turned to the two pages of which one is wanted', async () => {
  const { screen, show, turns, client, clock } = lectern(['one', 'two', 'three', 'four', 'five'])
  assert.deepEqual([screen.book.title, screen.book.pages.length, screen.page], ['T', 5, 1])
  await screen.turnTo(2)
  assert.deepEqual(turns(), [], 'it is open')
  let done = false
  const turning = screen.turnTo(4).then(() => { done = true })
  await settled()
  await clock.tick()
  assert.deepEqual([turns(), done], [[1], false])
  show(1)
  await clock.tick()
  await turning
  assert.equal(screen.page, 3)
  for (const page of [0, 6, 1.5]) await assert.rejects(screen.turnTo(page), { code: 'not_possible', message: /1 to 5/ })
  await screen.close()
  assert.deepEqual([turns(), client.state.screen.window], [[1, 1], undefined], 'it closes at that page, and the server does not answer')
  await assert.rejects(screen.turnTo(1), { code: 'not_possible', message: /closed/ })
})

test('a lectern without a book', () => {
  const { screen } = lectern(undefined)
  assert.throws(() => screen.book, { code: 'not_possible', message: /no book/ })
})
