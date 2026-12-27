import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cellAt } from '../actions/slots.ts'
import type { PlayerSlot } from '../protocol/enums.ts'
import type { ItemLike } from '../protocol/items.ts'
import { root, string } from '../protocol/nbt.ts'
import { Draft, accept } from './draft.ts'
import { CURSOR, InventoryState, OFFHAND, own, slotKey, type Place } from './inventory.ts'
import { stateOf } from '../../test/support/fake.ts'

const CRAFT = { type: 'craft_recipe', recipe: 1, times: 1 } as const

function draftWith (...items: Array<[Place, ItemLike]>) {
  const inventory = new InventoryState(items.map(([place, item], i) => [slotKey(place), { metadata: 0, stackId: 100 + i, ...item }]))
  const draft = new Draft(stateOf({ inventory }))
  const at = (place: Place) => { const item = draft.at(place); return item && `${item.count} ${item.name} #${item.stackId}` }
  return { draft, at }
}
/** All 36 slots with a full stack, but those that are given. */
const full = (...others: Array<[number, ItemLike]>): Array<[Place, ItemLike]> => Array.from({ length: 36 }, (_, slot) => [own(slot as PlayerSlot), others.find(([s]) => s === slot)?.[1] ?? { name: 'planks', count: 64 }])

test('a slot that the request has changed is named by the request', () => {
  const { draft, at } = draftWith([own(0), { name: 'stick', count: 10 }])
  draft.move(own(0), CURSOR, 4).move(CURSOR, own(1))
  assert.deepEqual(draft.actions.map(a => 'source' in a && [a.type, a.source.stackId]), [['take', 100], ['place', -1]])
  assert.deepEqual([at(own(0)), at(CURSOR), at(own(1))], ['6 stick #-1', undefined, '4 stick #-1'])
  assert.equal(draft.state.inventory.at(own(0))?.count, 10)
})

test('swap, drop, destroy and consume: all of a stack, or some', () => {
  const { draft, at } = draftWith([own(0), { name: 'stick', count: 10 }], [own(1), { name: 'diamond', count: 5 }])
  draft.swap(own(0), own(1)).drop(own(1), 3).drop(own(1)).destroy(own(0), 1).consume(own(0)).destroy(own(0))
  assert.deepEqual(draft.actions.slice(1).map(a => 'count' in a && [a.type, a.count]), [['drop', 3], ['drop', 7], ['destroy', 1], ['consume', 1], ['destroy', 3]])
  assert.deepEqual([at(own(0)), at(own(1))], [undefined, undefined])
})

test('an empty slot, or too few', () => {
  const { draft } = draftWith([own(0), { name: 'stick', count: 1 }])
  assert.throws(() => draft.need(own(1)), /hotbar 1 is empty/)
  assert.throws(() => draft.move(own(0), CURSOR, 2), /hotbar 0 has 1 stick, not 2/)
  for (const act of [() => draft.move(own(1), CURSOR), () => draft.drop(own(1)), () => draft.destroy(own(1))]) assert.throws(act, /hotbar 1 has nothing, not 0/)
})

test('results: onto stacks with room first, then into empty slots, in stacks of the item\'s size', () => {
  const { draft, at } = draftWith([own(3), { name: 'stick', count: 60 }], [own(0), { name: 'stick', count: 1, nbt: root({ a: string('b') }) }])
  draft.craft(CRAFT, [{ name: 'stick', count: 10 }], 2).output()
  assert.deepEqual([at(own(3)), at(own(1)), at(own(0))], ['64 stick #0', '16 stick #0', '1 stick #101'].map((s, i) => i < 2 ? s.replace('#0', '#-1') : s))
  const swords = draftWith()
  swords.draft.craft(CRAFT, [{ name: 'iron_sword', count: 1 }], 2).output()
  assert.deepEqual([swords.at(own(0)), swords.at(own(1))], ['1 iron_sword #-1', '1 iron_sword #-1'])
})

test('results: into a slot that is asked for, and a hotbar slot as the number keys do', () => {
  const { draft } = draftWith()
  draft.craft(CRAFT, [{ name: 'stick', count: 1 }]).output(own(2))
  draft.craft(CRAFT, [{ name: 'stick', count: 1 }]).output(own(20))
  draft.craft(CRAFT, [{ name: 'stick', count: 1 }]).output(CURSOR)
  assert.deepEqual(draft.actions.flatMap(a => 'destination' in a ? [[a.type, a.destination.container, a.destination.slot]] : []), [['take', 'hotbar', 2], ['place', 'hotbar_and_inventory', 20], ['take', 'cursor', 0]])
})

test('results: a first slot, unless something else is in it', () => {
  for (const [held, expected] of [[undefined, '1 stick #-1'], ['stick', '6 stick #-1'], ['diamond', '5 diamond #100']] as const) {
    const { draft, at } = draftWith(...held ? [[OFFHAND, { name: held, count: 5 }] as [Place, ItemLike]] : [])
    draft.craft(CRAFT, [{ name: 'stick', count: 1 }]).output(undefined, { first: OFFHAND })
    assert.equal(at(OFFHAND), expected)
  }
})

test('results: into the grid when the inventory is full, and nowhere without one', () => {
  const { draft, at } = draftWith(...full())
  draft.craft(CRAFT, [{ name: 'stick', count: 4 }]).output(undefined, { spare: [cellAt(28)] })
  assert.equal(at(cellAt(28)), '4 stick #-1')
  assert.throws(() => draft.craft(CRAFT, [{ name: 'diamond', count: 1 }]).output(), /The inventory is full/)
})

test('putBack: fills stacks, then empty slots, and drops the rest', () => {
  const some = draftWith(...full([5, { name: 'stick', count: 60 }]), [CURSOR, { name: 'stick', count: 10 }])
  some.draft.putBack(CURSOR)
  assert.deepEqual(some.draft.actions.map(a => 'count' in a && [a.type, a.count]), [['place', 4], ['drop', 6]])
  assert.deepEqual([some.at(own(5)), some.at(CURSOR)], ['64 stick #-1', undefined])
  const empty = draftWith([CURSOR, { name: 'stick', count: 10 }])
  empty.draft.putBack(CURSOR).putBack(CURSOR)
  assert.deepEqual([empty.draft.actions.length, empty.at(own(0))], [1, '10 stick #-1'])
})

test('accept: takes over the changes only when the server has accepted, and names a slot', () => {
  const slot = { container: 'cursor', slot: 0, count: 10, stackId: 77, name: '', durability: 0 } as const
  for (const [status, slots, moved] of [[0, [slot], true], [0, [], false], [49, [slot], false]] as const) {
    const { draft } = draftWith([own(0), { name: 'stick', count: 10 }])
    draft.move(own(0), CURSOR)
    accept(draft.state, draft, { id: draft.id, status, slots: [...slots] })
    assert.equal(draft.state.inventory.at(CURSOR)?.stackId, moved ? 77 : undefined)
  }
})
