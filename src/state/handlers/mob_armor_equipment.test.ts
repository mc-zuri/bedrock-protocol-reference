import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PacketsIn } from '../../protocol/packets.ts'
import { EMPTY, entityOf, stack, stateOf } from '../../../test/support/fake.ts'
import { mobArmorEquipment } from './mob_armor_equipment.ts'

const wearing = (id: bigint, parts: object) => ({ runtime_entity_id: id, helmet: EMPTY, chestplate: EMPTY, leggings: EMPTY, boots: EMPTY, ...parts }) as unknown as PacketsIn['mob_armor_equipment']

test('all that an entity wears comes at once, and what it holds stays', () => {
  const state = stateOf(), diamond = { name: 'diamond', count: 1, metadata: 0, stackId: 0 }, stick = { ...diamond, name: 'stick' }
  const zombie = entityOf('zombie', 90n), husk = entityOf('husk', 80n, { equipment: { mainhand: stick, offhand: stick, feet: stick } })
  state.entities.set(9n, zombie).set(8n, husk)
  mobArmorEquipment(state, wearing(9n, { helmet: stack('diamond', 1, 0) }))
  mobArmorEquipment(state, wearing(8n, { body: stack('diamond', 1, 0) }))
  mobArmorEquipment(state, wearing(7n, {}))
  assert.deepEqual([zombie.equipment, husk.equipment], [{ head: diamond }, { mainhand: stick, offhand: stick, body: diamond }])
})
