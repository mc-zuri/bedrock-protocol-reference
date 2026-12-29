import assert from 'node:assert/strict'
import { test } from 'node:test'
import { itemStates } from '../../test/support/fake.ts'
import { at, walking } from '../../test/support/walking.ts'
import { BedrockPhysicsEngine } from '../physics/bedrock.ts'
import { setBlock } from '../state/world.ts'

const HEIGHT = 20

/** The player stands on a tower with a bucket in the slot; the server does as the client says. */
function onTower (floor = 'stone', bucket: string | undefined = 'water_bucket', height = HEIGHT) {
  const physics = new BedrockPhysicsEngine(), game = walking('1.21.42', () => floor, physics), { state, put, client } = game
  for (let up = 1; up <= height; up++) put(at(0, 0, up), 'stone')
  physics.reset({ position: { x: 0.5, y: 101 + height, z: 0.5 }, velocity: { x: 0, y: 0, z: 0 }, onGround: true, collidedVertically: true, collidedHorizontally: false })
  state.globals.items.register(itemStates(['water_bucket', 'bucket', 'stick']))
  if (bucket) state.inventory.apply([['inventory 4', { name: bucket, count: 1, metadata: 0, stackId: 7 }]])
  const seen = { poured: [] as number[], fell: 0 }
  let last = client.player.position.y, wet = false
  const each = () => {
    const { y } = client.player.position, water = client.world.findBlock('water', { distance: 6 })
    seen.fell = Math.max(seen.fell, last - y)
    last = y
    if (water && !wet) {
      seen.poured.push(y - water.position.y)
      game.update(water.position, 'water')
    }
    // the server takes the water that the bucket has got
    if (water && client.inventory.count('water_bucket')) setBlock(state.world, water.position, state.globals.registry.blocksByName['air']!.defaultState!)
    wet = !!water
  }
  return { ...game, each, seen }
}

test('it drops from a tower into its own water, and has that again', async () => {
  const { go, each, seen, client, state } = onTower()
  await assert.rejects(go(at(5, 0)), /There is no way/)
  assert.deepEqual(await go(at(5, 0), { pourWater: true }, each), [5, 1, 0])
  assert.equal(seen.poured.length, 1)
  assert.ok(seen.poured[0]! > 0 && seen.poured[0]! <= 3 && seen.fell > 0.9, JSON.stringify(seen))
  assert.deepEqual([client.inventory.count('water_bucket'), client.world.findBlock('water', { distance: 9 }), Object.values(state.input.held).some(Boolean)], [1, undefined, false])
})

test('not without water, not on what soaks it up or opens, and not in the Nether', async () => {
  await assert.rejects(onTower('stone', 'bucket').go(at(5, 0), { pourWater: true }), /There is no way/)
  await assert.rejects(onTower('oak_leaves').go(at(5, 0), { pourWater: true }), /There is no way/)
  await assert.rejects(onTower('chest').go(at(5, 0), { pourWater: true }), /There is no way/)
  const nether = onTower()
  nether.state.world.dimension = 1
  await assert.rejects(nether.go(at(5, 0), { pourWater: true }), /There is no way/)
})

test('it goes on without the water when the server does not give that back, or when it is gone', async () => {
  const kept = onTower()
  assert.deepEqual(await kept.go(at(5, 0), { pourWater: true }), [5, 1, 0])
  const { go, client, state } = onTower()
  assert.deepEqual(await go(at(5, 0), { pourWater: true }, () => {
    const water = client.world.findBlock('water', { distance: 6 })
    if (water && state.player.inWater) setBlock(state.world, water.position, state.globals.registry.blocksByName['air']!.defaultState!)
  }), [5, 1, 0])
})

test('who loses the bucket on the way stays up there', async () => {
  const { go, client, state } = onTower()
  client.events.on('pathChange', ({ path }) => { if (path.length) state.inventory.apply([['inventory 4', undefined]]) })
  await assert.rejects(go(at(5, 0), { pourWater: true }), /There is no way/)
  assert.ok(client.player.position.y >= 101 + HEIGHT)
})
