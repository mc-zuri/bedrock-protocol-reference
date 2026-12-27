import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPacket } from './index.ts'
import { packet } from '../../../test/support/fake-connection.ts'
import { entityOf, stateOf } from '../../../test/support/fake.ts'

test('by its unique id, and nobody rides it any more', () => {
  const state = stateOf({ player: { riding: { entityId: 9n, driver: true, angularVelocity: 0 } } })
  const remove = (id: bigint) => { applyPacket(state, { name: 'remove_entity', params: packet('remove_entity', { entity_id_self: id }) }); return [state.entities.size, state.player.riding?.entityId] }
  state.entities.set(9n, entityOf('horse', 90n)).set(8n, entityOf('pig', 80n))
  assert.deepEqual([remove(9n), remove(80n), remove(90n)], [[2, 9n], [1, 9n], [0, undefined]])
})
