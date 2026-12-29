import assert from 'node:assert/strict'
import { test } from 'node:test'
import { POSITION, after } from '../../../test/support/receive.ts'

const PLAYER = { entity_id: 1n, runtime_entity_id: 5, player_gamemode: 'creative' }

test('who and where the player is', () => {
  const { player, input: { camera } } = after('start_game', { ...PLAYER, player_position: POSITION, rotation: { x: 15, z: 90 }, movement_authority: 'client' })
  assert.deepEqual([player.entityId, player.gameMode, player.position, player.rotation, player.movementAuthority], [5n, 'creative', POSITION, { pitch: 15, yaw: 90 }, 'client'])
  assert.deepEqual([camera.pitch, camera.yaw, camera.deltaYaw], [15, 90, 0], 'the player goes on from there')
  assert.deepEqual(after('start_game', { ...PLAYER, spawn: POSITION }, {}, '1.16.201').player.position, POSITION)
  assert.deepEqual(after('start_game', PLAYER).player.position, { x: 0, y: 0, z: 0 })
})

test('the game mode can be the one of the world', () => {
  assert.equal(after('start_game', { ...PLAYER, player_gamemode: 'fallback', world_gamemode: 'creative' }).player.gameMode, 'creative')
})

test('the network ids of the items, until 1.21.60', () => {
  const { globals: { items } } = after('start_game', { ...PLAYER, itemstates: [{ name: 'minecraft:emerald', runtime_id: 701 }] })
  assert.equal(items.networkId('emerald'), 701)
  assert.equal(after('start_game', PLAYER).globals.items.has('diamond'), true)
})

test('the dimension, and the runtime ids of blocks as numbers or hashes', () => {
  const start = (params: object) => { const { world } = after('start_game', { ...PLAYER, ...params }, {}, '1.21.0'); return [world.dimension, world.registry.blocksByName['stone']?.defaultState] as const }
  const [nether, number] = start({ dimension: 'nether', block_network_ids_are_hashes: false }), [end, hash] = start({ dimension: 2, block_network_ids_are_hashes: true })
  assert.deepEqual([nether, end, start({ dimension: 'other' })[0]], [1, 2, 0])
  assert.notEqual(number, hash)
})

test('the weather and the difficulty', () => {
  const { environment } = after('start_game', { ...PLAYER, difficulty: 3, rain_level: 1, lightning_level: 0.5 })
  assert.deepEqual([environment.difficulty, environment.rain, environment.thunder], ['hard', 1, 0.5])
})
