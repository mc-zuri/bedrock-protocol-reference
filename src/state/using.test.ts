import assert from 'node:assert/strict'
import { test } from 'node:test'
import { endUse, startUse } from './using.ts'
import type { Item } from '../protocol/items.ts'
import { root, string } from '../protocol/nbt.ts'
import { stateOf } from '../../test/support/fake.ts'

/** A player at tick 100 who starts to use what is in the hand. */
function using (name: string | undefined, more: Partial<Item> = {}) {
  const state = stateOf({ player: { tick: 100n } })
  const hold = (held: string, changed: Partial<Item> = {}) => { state.inventory.apply([['inventory 0', { name: held, count: 2, metadata: 0, stackId: 1, ...more, ...changed }]]) }
  if (name) hold(name)
  startUse(state)
  const at = (tick: bigint) => { state.player.tick = tick; endUse(state); return state.player.using !== undefined }
  return { state, hold, at }
}

test('what lasts: food and a potion for a time, a bow until it is let go, a crossbow until it is loaded, and other items not at all', () => {
  const lasts = (name?: string) => { const { player: { using: use } } = using(name).state; return use && (use.until === undefined ? 'held' : Number(use.until - use.since)) }
  assert.deepEqual(['apple', 'cooked_beef', 'rabbit_stew', 'dried_kelp', 'potion', 'bow', 'crossbow', 'snowball', undefined].map(lasts), [32, 32, 32, 16, 32, 'held', 'held', undefined, undefined])
})

test('it is over when its time is', () => {
  const { at } = using('apple')
  assert.deepEqual([at(100n), at(131n), at(132n), at(133n)], [true, true, false, false])
  assert.equal(using('bow').at(999n), true)
})

test('it is over when the item in the hand is another, or has changed, but not when it has a new id', () => {
  const after = (name: string, changed: Partial<Item>) => { const { hold, at } = using('crossbow'); hold(name, changed); return at(101n) }
  assert.deepEqual([after('crossbow', { stackId: 9 }), after('crossbow', { nbt: root({ chargedItem: string('arrow') }) }), after('crossbow', { count: 1 }), after('bow', {})], [true, false, false, false])
})
