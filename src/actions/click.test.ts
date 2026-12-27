import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Button } from './click.ts'
import type { PlayerSlot } from '../protocol/enums.ts'
import type { ItemLike } from '../protocol/items.ts'
import { CURSOR, own, type Place } from '../state/inventory.ts'
import { make } from '../../test/support/make.ts'

const sticks = (count: number): ItemLike => ({ name: 'stick', count })

function click (held: number, there: ItemLike | undefined, button?: Button, at: Place = own(0)) {
  const items: Array<[Place, ItemLike]> = [...(held ? [[CURSOR, sticks(held)] as [Place, ItemLike]] : []), ...(there ? [[at, there] as [Place, ItemLike]] : [])]
  const { draft, types } = make('clickSlot', { at, ...(button && { button }) }, items)
  return [types.join(), draft.at(CURSOR)?.count, draft.at(at)?.count]
}

test('an empty cursor takes all, or the bigger half', () => {
  assert.deepEqual([click(0, sticks(5)), click(0, sticks(5), 'right'), click(0, undefined)], [['take', 5, undefined], ['take', 3, 2], ['', undefined, undefined]])
})

test('a stack on the cursor goes down as far as there is room, one by one with the right button, or changes places', () => {
  assert.deepEqual([click(5, undefined), click(5, sticks(62)), click(5, sticks(1), 'right'), click(5, sticks(64))],
    [['place', undefined, 5], ['place', 3, 64], ['place', 4, 2], ['', 5, 64]])
  assert.deepEqual(click(5, { name: 'diamond', count: 2 }), ['swap', 2, 5])
  assert.deepEqual(click(5, undefined, 'left', { container: 'enchanting_input', slot: 14 }), ['place', 4, 1])
})

test('sendHome fills the player\'s slots and leaves the rest where it is', () => {
  const from: Place = { container: 'container', slot: 0 }
  const full = Array.from({ length: 36 }, (_, slot): [Place, ItemLike] => [own(slot as PlayerSlot), slot === 3 ? sticks(60) : { name: 'diamond', count: 64 }])
  const { draft, types } = make('sendHome', { from }, [[from, sticks(10)], ...full])
  assert.deepEqual([types, draft.at(from)?.count, draft.at(own(3))?.count], [['place'], 6, 64])
})
