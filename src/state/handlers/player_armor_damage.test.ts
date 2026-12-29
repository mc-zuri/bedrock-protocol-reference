import assert from 'node:assert/strict'
import { test } from 'node:test'
import { stateOf } from '../../../test/support/fake.ts'
import { int, root, string } from '../../protocol/nbt.ts'
import { playerArmorDamage } from './player_armor_damage.ts'

test('what the player wears has the damage that the server says, and keeps its other tags', () => {
  const state = stateOf(), { inventory: { slots } } = state, item = { count: 1, metadata: 0, stackId: 5 }, type = { _value: 3, head: true, chest: true, legs: false, feet: false }
  const damages = () => [0, 1, 2, 3].map(slot => slots.get(`armor ${slot}`)?.nbt?.value['Damage']?.value)
  slots.set('armor 0', { ...item, name: 'iron_helmet' }).set('armor 1', { ...item, name: 'elytra', nbt: root({ Damage: int(40), note: string('mine') }) })
  playerArmorDamage(state, { type, helmet_damage: 3, chestplate_damage: 38 })
  assert.deepEqual([damages(), slots.get('armor 1')?.nbt?.value['note']], [[3, 38, undefined, undefined], string('mine')])
  playerArmorDamage(state, { entries: [{ armor_slot: 'chestplate', damage: 0 }, { armor_slot: 'boots', damage: 7 }] })
  assert.deepEqual([damages(), slots.size], [[3, 0, undefined, undefined], 2])
})
