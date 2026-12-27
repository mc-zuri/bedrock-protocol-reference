import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPacket } from './index.ts'
import { packet } from '../../../test/support/fake-connection.ts'
import { entityOf, stateOf } from '../../../test/support/fake.ts'

test('an entity that is killed is there until its animation is over', () => {
  const state = stateOf(), event = (id: bigint, name: string) => { applyPacket(state, { name: 'entity_event', params: packet('entity_event', { runtime_entity_id: id, event_id: name, data: 0 }) }) }
  state.entities.set(2n, entityOf('pig', 2n))
  event(2n, 'hurt_animation')
  assert.equal(state.entities.get(2n)?.dying, undefined)
  event(2n, 'death_animation')
  event(3n, 'death_animation')
  assert.equal(state.entities.get(2n)?.dying, true)
  event(2n, 'firework_particles')
  assert.equal(state.entities.get(2n)?.burst, true)
})
