import assert from 'node:assert/strict'
import { test } from 'node:test'
import { own, type Item } from '../../src/index.ts'
import { slotKey } from '../../src/state/inventory.ts'
import { itemStates } from '../../test/support/fake.ts'
import { at, FLOOR, walking } from '../../test/support/walking.ts'
import { Hands } from '../server/hands.ts'

function handling (floor?: Parameters<typeof walking>[1]) {
  const game = walking('1.21.42', floor), { client, state, connection } = game, hands = new Hands(client)
  state.globals.items.register(itemStates(['stone', 'bucket', 'water_bucket', 'stick']))
  const hold = (item: Partial<Item> & { name: string }) => { state.inventory.apply([[slotKey(own(state.player.selected)), { count: 1, metadata: 0, stackId: 5, ...item }]]) }
  const clicks = () => connection.sent.splice(0).flatMap(({ name, params }) => {
    const data = name === 'inventory_transaction' && 'transaction' in params && params.transaction.transaction_data
    return typeof data === 'object' && 'block_position' in data ? [data.block_position] : []
  })
  return { ...game, hands, hold, clicks }
}

test('a bucket is used on the water before the crosshair, and a stick on the block under it', async () => {
  const { client, put, hands, hold, clicks } = handling(), water = at(0, 2, 0)
  put(at(0, 2, -1), 'stone')
  put(water, 'water')
  client.input.lookAt({ x: 0.5, y: water.y + 0.5, z: 2.5 })
  for (const [name, position] of [['bucket', water], ['stick', at(0, 2, -1)]] as const) {
    hold({ name })
    clicks()
    await hands.use(true)
    assert.deepEqual(clicks()[0], position, name)
    await hands.use(false)
  }
})

test('with the button held a pillar grows under who jumps, until it is let go', async () => {
  const { client, state, clock, hands, hold } = handling(), stone = state.globals.registry.blocksByName['stone']!.defaultState!
  const top = () => { let y = FLOOR; while (client.world.runtimeIdAt({ x: 0, y: y + 1, z: 0 }) === stone) y++; return y - FLOOR }
  hold({ name: 'stone', count: 64, blockId: stone })
  client.input.look(90, 0)
  client.input.setKey('jump', true)
  await hands.use(true)
  for (let tick = 0; tick < 80; tick++) await clock.tick()
  const built = top()
  assert.ok(built >= 3, `${built} blocks`)
  await hands.use(false)
  for (let tick = 0; tick < 40; tick++) await clock.tick()
  assert.equal(top(), built)
})

test('with the button held a bridge grows before who sneaks backwards', async () => {
  const { client, state, clock, hands, hold } = handling((_x, z) => z < 1 ? 'stone' : undefined), stone = state.globals.registry.blocksByName['stone']!.defaultState!
  hold({ name: 'stone', count: 64, blockId: stone })
  client.input.look(80, 180)
  client.input.setKey('sneak', true)
  client.input.setKey('back', true)
  await hands.use(true)
  for (let tick = 0; tick < 160; tick++) await clock.tick()
  assert.ok(client.player.position.z > 4 && Math.abs(client.player.position.y - FLOOR - 1) < 0.01, JSON.stringify(client.player.position))
  assert.equal(client.world.runtimeIdAt({ x: 0, y: FLOOR, z: 3 }), stone)
})
