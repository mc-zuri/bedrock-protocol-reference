import assert from 'node:assert/strict'
import { test } from 'node:test'
import { POSITION, after } from '../../../test/support/receive.ts'
import { entityOf } from '../../../test/support/fake.ts'

const LOOK = { pitch: 1, yaw: 2, head_yaw: 3 }

test('all of it, under the names of all versions', () => {
  const entity = entityOf('horse', 90n, {
    position: POSITION, start: POSITION, rotation: { pitch: 1, yaw: 2, headYaw: 3 }, velocity: { x: 4, y: 5, z: 6 },
    attributes: new Map([['minecraft:movement', 0.25]]), metadata: new Map([['boundingbox_width', 1.4]]), since: 0n
  })
  const same = { entity_type: 'minecraft:horse', ...LOOK, attributes: [{ name: 'minecraft:movement', min: 0, value: 0.25, max: 1 }], metadata: [{ key: 'boundingbox_width', type: 'float', value: 1.4 }] }
  for (const params of [{ runtime_id: 9n, unique_id: 90n, position: POSITION, velocity: { x: 4, y: 5, z: 6 } }, { runtime_entity_id: 9n, entity_id_self: 90n, ...POSITION, speed_x: 4, speed_y: 5, speed_z: 6 }]) {
    assert.deepEqual([...after('add_entity', { ...same, ...params }).entities], [[9n, entity]])
  }
})

test('one without an id is left out, and one without a position is at 0', () => {
  const bare = { entity_type: 'minecraft:horse', ...LOOK, attributes: [], metadata: [] }
  assert.equal(after('add_entity', { ...bare, runtime_id: 9n }).entities.size, 0)
  assert.equal(after('add_entity', { ...bare, unique_id: 9n }).entities.size, 0)
  const { position, velocity } = after('add_entity', { ...bare, runtime_id: 9n, unique_id: 90n }).entities.get(9n) ?? {}
  assert.deepEqual([position, velocity], [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }])
})
