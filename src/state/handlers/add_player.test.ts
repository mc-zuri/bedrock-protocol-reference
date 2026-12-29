import assert from 'node:assert/strict'
import { test } from 'node:test'
import { stack } from '../../../test/support/fake.ts'
import { POSITION, after } from '../../../test/support/receive.ts'

const LOOK = { pitch: 1, yaw: 2, head_yaw: 3, metadata: [{ key: 'boundingbox_width', type: 'float', value: 0.6 }] }

test('another player is an entity, under the names of all versions', () => {
  for (const params of [{ runtime_id: 9n, unique_id: 90n, position: POSITION, velocity: { x: 4, y: 5, z: 6 } }, { runtime_entity_id: 9n, entity_id_self: 90n, ...POSITION, speed_x: 4, speed_y: 5, speed_z: 6 }]) {
    const player = after('add_player', { ...LOOK, ...params }).entities.get(9n)
    assert.deepEqual([player?.type, player?.uniqueId, player?.position, player?.start, player?.velocity, player?.metadata.get('boundingbox_width')], ['minecraft:player', 90n, POSITION, POSITION, { x: 4, y: 5, z: 6 }, 0.6])
  }
})

test('one without an id is left out, and one without a position is at 0', () => {
  assert.deepEqual([after('add_player', { ...LOOK, runtime_id: 9n }).entities.size, after('add_player', { ...LOOK, unique_id: 9n }).entities.size], [0, 0])
  const { position, velocity } = after('add_player', { ...LOOK, runtime_id: 9n, unique_id: 90n }).entities.get(9n) ?? {}
  assert.deepEqual([position, velocity], [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }])
})

test('it comes with what it holds', () => {
  const equipment = after('add_player', { ...LOOK, runtime_id: 9n, unique_id: 90n, held_item: stack('stick', 2, 0) }).entities.get(9n)?.equipment
  assert.deepEqual(equipment, { hand: { name: 'stick', count: 2, metadata: 0, stackId: 0 } })
})
