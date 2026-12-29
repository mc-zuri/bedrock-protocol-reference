import assert from 'node:assert/strict'
import { test } from 'node:test'
import { entityOf, joined } from '../../test/support/fake.ts'
import { EYE_HEIGHT } from '../state/player.ts'
import { columnAt, setBlock } from '../state/world.ts'

function around () {
  const { client, client: { state, entities } } = joined(), { x, y, z } = { x: 8.5, y: 100, z: 8 }
  state.player.position = { x, y: y + EYE_HEIGHT, z }
  const at = (type: string, id: bigint, far: number, more = {}) => state.entities.set(id, entityOf(type, id * 10n, { position: { x, y, z: z + far }, ...more }))
  at('player', 1n, 0)
  at('cow', 2n, 5)
  at('pig', 3n, 3)
  at('cow', 4n, 1, { dying: true })
  at('cow', 5n, 2)
  return { client, state, entities, at }
}

test('the nearest first: not the player itself, and nothing that dies', () => {
  const { entities } = around(), ids = (...of: Parameters<typeof entities.near>) => entities.near(...of).map(({ id }) => id)
  assert.deepEqual([ids(), ids('cow'), ids('minecraft:cow', 3), ids(/^p.g$/), ids(({ uniqueId }) => uniqueId === 30n)], [[5n, 3n, 2n], [5n, 2n], [5n], [3n], [3n]])
  assert.deepEqual([entities.nearest()?.distance, entities.nearest('sheep'), entities.get(2n)?.type], [2, undefined, 'cow'])
})

test('a block hides an entity', () => {
  const { state, entities, at } = around(), { world } = state
  at('cow', 6n, 0)
  assert.deepEqual([entities.canSee(2n), entities.canSee(6n), entities.canSee(9n)], [true, true, false])
  columnAt(world, 0, 0)
  setBlock(world, { x: 8, y: 100, z: 11 }, world.registry.blocksByName['stone']!.defaultState!)
  assert.deepEqual([entities.canSee(2n), entities.canSee(5n)], [false, true])
  state.entities.get(2n)!.metadata.set('boundingbox_height', 9)
  assert.equal(entities.canSee(2n), true)
})
