import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compound, compounds, int, root, string } from '../protocol/nbt.ts'
import { stateOf } from '../../test/support/fake.ts'
import { crafterAt } from './crafter.ts'
import { lecternAt } from './lectern.ts'
import { blockKey } from './world.ts'

const AT = { x: 1, y: 2, z: 3 }

test('the book on a lectern, and its open pages', () => {
  const { world } = stateOf()
  assert.deepEqual([lecternAt(world, undefined), lecternAt(world, AT)], [undefined, undefined])
  const set = (nbt: Parameters<typeof root>[0]) => { world.blockEntities.set(blockKey(AT), root(nbt)) }
  set({ page: int(0) })
  assert.equal(lecternAt(world, AT), undefined, 'without a book')
  const pages = compounds(['a', 'b', 'c'].map(text => ({ text: string(text) })))
  set({ page: int(1), totalPages: int(3), book: compound({ tag: compound({ title: string('T'), author: string('A'), pages }) }) })
  assert.deepEqual(lecternAt(world, AT), { book: { title: 'T', author: 'A', pages: ['a', 'b', 'c'] }, opening: 1, count: 3 })
  set({ book: compound({}) })
  assert.deepEqual(lecternAt(world, AT), { book: { title: undefined, author: undefined, pages: [] }, opening: 0, count: 0 })
})

test('a crafter that is not known has no shut cells', () => {
  const { world } = stateOf()
  assert.deepEqual([crafterAt(world, undefined), crafterAt(world, AT)], [{ shut: [], crafts: false }, { shut: [], crafts: false }])
  world.blockEntities.set(blockKey(AT), root({ disabled_slots: int(0b101), crafting_ticks_remaining: int(5) }))
  assert.deepEqual(crafterAt(world, AT), { shut: [0, 2], crafts: true })
})
