import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPacket } from './index.ts'
import { packet } from '../../../test/support/fake-connection.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { POSITION } from '../../../test/support/receive.ts'

test('by its unique id', () => {
  const state = stateOf(), remove = (id: bigint) => { applyPacket(state, { name: 'remove_entity', params: packet('remove_entity', { entity_id_self: id }) }); return state.entities.size }
  state.entities.set(9n, { type: 'minecraft:horse', uniqueId: 90n, position: POSITION })
  assert.deepEqual([remove(9n), remove(90n)], [1, 0])
})
