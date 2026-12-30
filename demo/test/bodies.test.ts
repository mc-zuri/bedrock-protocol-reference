import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Item } from '../../src/index.ts'
import { entityOf, joined } from '../../test/support/fake.ts'
import { bodyOf, ownBody } from '../server/bodies.ts'

const item = (name: string): Item => ({ name, count: 1, metadata: 0, stackId: 1 })

test('the models get how one moves, what it holds and what it wears', () => {
  const { client } = joined(), { player, inventory } = client.state
  inventory.slots.clear()
  assert.deepEqual(ownBody(client), { flags: [] })
  Object.assign(player.flags, { swimming: true, sprinting: true })
  assert.deepEqual(ownBody(client).flags, ['sprinting', 'swimming'])
  Object.assign(player.flags, { swimming: false, sprinting: false, gliding: true })
  assert.deepEqual(ownBody(client).flags, ['gliding'])
  player.flags.gliding = false
  player.riding = { entityId: 5n, driver: true, angularVelocity: 0 }
  assert.deepEqual(ownBody(client).flags, ['riding'])
  const zombie = entityOf('zombie', 5n, { metadata: new Map<string, unknown>([['flags', { _value: 1n, swimming: true, onfire: false }], ['flags_extended', { crawling: true }]]) })
  assert.deepEqual(bodyOf(zombie), { flags: ['swimming', 'crawling'] })
  zombie.equipment = { mainhand: item('iron_sword'), offhand: item('shield'), chest: item('elytra') }
  assert.deepEqual(bodyOf(zombie), { flags: ['swimming', 'crawling'], held: 'iron_sword', offhand: 'shield', armor: { chest: 'elytra' } })
})
