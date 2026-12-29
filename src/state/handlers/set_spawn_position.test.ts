import assert from 'node:assert/strict'
import { test } from 'node:test'
import { POSITION, after } from '../../../test/support/receive.ts'

const NONE = { x: -2147483648, y: -2147483648, z: -2147483648 }, spawnOf = (params: object) => {
  const { spawn, worldSpawn } = after('set_spawn_position', params).environment
  return { spawn, worldSpawn }
}

test('the point of the player, with its bed, and the one of the world', () => {
  assert.deepEqual(spawnOf({ spawn_type: 'player', player_position: POSITION, world_position: { ...POSITION, x: 2 }, dimension: 0 }), { spawn: { position: POSITION, dimension: 0, block: { ...POSITION, x: 2 } }, worldSpawn: undefined })
  assert.deepEqual(spawnOf({ spawn_type: 'world', player_position: POSITION, world_position: NONE, dimension: 0 }), { spawn: undefined, worldSpawn: { position: POSITION, dimension: 0 } })
  assert.deepEqual(spawnOf({ spawn_type: 'player', player_position: NONE, world_position: NONE, dimension: 3 }), { spawn: undefined, worldSpawn: undefined })
})
