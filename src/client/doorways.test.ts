import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Vec3 } from '../protocol/packets.ts'
import { at, FLOOR, walking } from '../../test/support/walking.ts'
import { doorAt, type Leaf } from '../state/door.ts'

type Game = ReturnType<typeof walking>
type States = Record<string, string | number>
const VERSIONS = ['1.16.201', '1.19.1', '1.21.42', '1.26.70']
const FACINGS = ['south', 'west', 'north', 'east']

/** Puts a block with these states, by a facing 0 to 3 where it has one; the server turns it with each click, but not one of iron. */
function doors ({ state, connection, putId }: Game) {
  const { blocksByName, blockStatesByStateId } = state.globals.registry, placed: Array<{ position: Vec3, name: string, states: States }> = []
  const idOf = (name: string, wanted: States) => {
    const { minStateId, maxStateId } = blocksByName[name]! as unknown as { minStateId: number, maxStateId: number }
    for (let id = minStateId; id <= maxStateId; id++) {
      const states = blockStatesByStateId[id]!.states as Record<string, { value: unknown }>
      const facing = states['minecraft:cardinal_direction'] ? FACINGS.indexOf(String(states['minecraft:cardinal_direction'].value)) : Number(states['direction']?.value)
      if (Object.entries(wanted).every(([key, value]) => key === 'facing' ? facing === value : Number(states[key]!.value) === value)) return id
    }
    throw new Error(`${name} has no ${JSON.stringify(wanted)}`)
  }
  const place = (position: Vec3, name: string, states: States) => {
    placed.push({ position, name, states })
    putId(position, idOf(name, states))
  }
  const door = (position: Vec3, name: string, facing: number, open = 0, hinge = 0) => {
    place(position, name, { facing, open_bit: open, upper_block_bit: 0 })
    place({ ...position, y: position.y + 1 }, name, { upper_block_bit: 1, door_hinge_bit: hinge, open_bit: 0 })
  }
  let clicks = 0
  const each = (opens = true) => () => {
    for (const { name, params } of connection.sent.splice(0)) {
      if (name !== 'inventory_transaction') continue
      const { transaction: { transaction_data: { action_type: action, block_position: to } } } = params as { transaction: { transaction_data: { action_type: string, block_position: Vec3 } } }
      const one = action === 'click_block' && placed.findLast(({ position: { x, y, z } }) => x === to.x && y === to.y && z === to.z)
      if (!one) continue
      clicks++
      if (!opens) continue
      one.states = { ...one.states, open_bit: 1 - Number(one.states['open_bit']) }
      connection.receive('update_block', { position: to, block_runtime_id: idOf(one.name, one.states) })
    }
  }
  return { place, door, each, clicks: () => { const all = clicks; clicks = 0; return all } }
}

/** Walls around the player, three high, with a way through that is one cell wide on the side of 3 0. */
function pen ({ put }: Game, high = 2): void {
  for (let up = 1; up < 5; up++) for (let i = -3; i < 4; i++) for (const [x, z] of [[i, -3], [i, 3], [-3, i], [3, i]] as const) if (x !== 3 || z || up > high) put(at(x, z, up), 'stone')
}

test('through a gate, when it may open it', async () => {
  for (const version of VERSIONS) {
    const game = walking(version), { go, client } = game, { place, each, clicks } = doors(game)
    pen(game)
    place(at(3, 0), 'fence_gate', { facing: 1, open_bit: 0 })
    await assert.rejects(go(at(8, 0)), /There is no way/)
    await assert.rejects(go(at(8, 0), { openDoors: true }, each(false)), /gets stuck/)
    clicks()
    assert.deepEqual(await go(at(8, 0), { openDoors: true }, each()), [8, 1, 0], version)
    assert.deepEqual([clicks(), client.problems], [1, []], version)
    // it is open now
    assert.deepEqual(await go(at(0, 0)), [0, 1, 0], version)
  }
})

test('through a door that is shut, along one that is open, and past one that stands in the way', async () => {
  for (const version of VERSIONS) {
    for (const facing of [0, 1, 2, 3]) {
      for (const [open, hinge] of [[0, 0], [0, 1], [1, 0], [1, 1]] as const) {
        const game = walking(version), { go, client } = game, { door, each, clicks } = doors(game), what = `${version} ${facing} ${open} ${hinge}`
        pen(game)
        door(at(3, 0), 'wooden_door', facing, open, hinge)
        // shut it is across the way when it faces along it
        const across = (facing % 2 === 0) !== (open === 1)
        if (across) await assert.rejects(go(at(8, 0)), /There is no way/, what)
        assert.deepEqual(await go(at(8, 0), { openDoors: across }, each()), [8, 1, 0], what)
        assert.deepEqual([clicks(), client.problems], [across ? 1 : 0, []], what)
        assert.deepEqual(await go(at(0, 0)), [0, 1, 0], what)
      }
      if (version !== '1.21.42') break
    }
  }
})

test('up a step into a doorway, and down again', async () => {
  const game = walking(), { put, go } = game, { door, each, clicks } = doors(game)
  pen(game, 3)
  for (let x = 3; x < 6; x++) put(at(x, 0), 'stone')
  door(at(3, 0, 2), 'wooden_door', 0)
  assert.deepEqual(await go(at(8, 0), { openDoors: true }, each()), [8, 1, 0])
  assert.equal(clicks(), 1)
  assert.deepEqual(await go(at(0, 0)), [0, 1, 0])
})

test('a door of iron stays shut: it is dug, when that may be', async () => {
  const game = walking(), { go, client, update } = game, { door, each } = doors(game)
  pen(game)
  door(at(3, 0), 'iron_door', 0)
  await assert.rejects(go(at(8, 0), { openDoors: true }, each()), /There is no way/)
  client.state.player.gameMode = 'creative'
  for (const up of [1, 2, 3, 4]) for (let i = -3; i < 4; i++) for (const [x, z] of [[i, -3], [i, 3], [-3, i], [3, i]] as const) if (x !== 3 || z || up > 2) game.put(at(x, z, up), 'bedrock')
  for (let x = -2; x < 3; x++) for (let z = -2; z < 3; z++) game.put(at(x, z, 0), 'bedrock')
  // not beside lava
  game.put(at(4, 0), 'lava')
  await assert.rejects(go(at(8, 0), { openDoors: true, dig: true }), /There is no way/)
  game.put(at(4, 0), 'air')
  const dig = () => { for (const { name } of game.connection.sent.splice(0)) if (name === 'player_auth_input' && client.state.player.digging) for (const up of [1, 2]) update(at(3, 0, up), 'air') }
  assert.deepEqual(await go(at(8, 0), { openDoors: true, dig: true }, dig), [8, 1, 0])
})

test('over trapdoors, under them, and down through one', async () => {
  for (const version of VERSIONS) {
    const game = walking(version), { put, go, client } = game, { place, each, clicks } = doors(game)
    pen(game)
    // a high one leaves room for the head, but not for who stands on a low one
    place(at(3, 0, 2), 'trapdoor', { facing: 2, open_bit: 0, upside_down_bit: 1 })
    assert.deepEqual(await go(at(8, 0)), [8, 1, 0], version)
    place(at(3, 0), 'trapdoor', { facing: 2, open_bit: 0, upside_down_bit: 0 })
    await assert.rejects(go(at(0, 0)), /There is no way/, version)
    assert.deepEqual(await go(at(0, 0), { openDoors: true }, each()), [0, 1, 0], version)
    assert.equal(clicks(), 1, version)
    // where the head is, and out of its cell
    game.put(at(3, 0), 'air')
    place(at(3, 0, 2), 'trapdoor', { facing: 1, open_bit: 1, upside_down_bit: 1 })
    await assert.rejects(go(at(8, 0)), /There is no way/, version)
    assert.deepEqual(await go(at(8, 0), { openDoors: true }, each()), [8, 1, 0], version)
    assert.equal(clicks(), 1, version)
    assert.deepEqual(await go(at(0, 0)), [0, 1, 0], version)
    game.put(at(3, 0, 2), 'air')
    place(at(3, 0), 'trapdoor', { facing: 2, open_bit: 0, upside_down_bit: 0 })
    assert.deepEqual(await go(at(8, 0)), [8, 1, 0], version)
    // across the way: a click lays it down
    place(at(3, 0), 'trapdoor', { facing: 1, open_bit: 1, upside_down_bit: 0 })
    await assert.rejects(go(at(0, 0)), /There is no way/, version)
    assert.deepEqual(await go(at(0, 0), { openDoors: true }, each()), [0, 1, 0], version)
    assert.equal(clicks(), 1, version)
    // a cellar
    for (let up = -3; up < 0; up++) for (let x = -2; x < 3; x++) for (let z = -2; z < 3; z++) if (x || z || up === -3) put(at(x, z, up), 'stone')
    place(at(0, 0, 0), 'trapdoor', { facing: 0, open_bit: 0, upside_down_bit: 1 })
    assert.deepEqual(await go(at(1, 1)), [1, 1, 1], version)
    await assert.rejects(go(at(0, 0, -2)), /There is no way/, version)
    assert.deepEqual(await go(at(0, 0, -2), { openDoors: true }, each()), [0, -2, 0], version)
    assert.deepEqual([clicks(), client.problems], [1, []], version)
  }
})

test('nobody flies through a door that is shut', async () => {
  const game = walking(), { go, client } = game, { door, each, clicks } = doors(game)
  pen(game)
  for (let x = -3; x < 4; x++) for (let z = -3; z < 4; z++) game.put(at(x, z, 5), 'stone')
  door(at(3, 0), 'wooden_door', 0)
  Object.assign(client.state.player.abilities, { mayFly: true })
  await assert.rejects(go(at(8, 0), { fly: true }, each()), /There is no way/)
  assert.deepEqual([await go(at(8, 0), { fly: true, openDoors: true }, each()), clicks()], [[8, 1, 0], 1])
})

test('half a door is shut, and other blocks are none', () => {
  const game = walking(), { place } = doors(game), { client: { state: { world } } } = game, west: Leaf = [0, 0, 0, Math.fround(0.1825), 1, 1]
  place(at(3, 0), 'wooden_door', { facing: 1, open_bit: 1, upper_block_bit: 0 })
  place(at(5, 0), 'wooden_door', { facing: 1, open_bit: 1, upper_block_bit: 1 })
  assert.deepEqual([at(3, 0), at(5, 0)].map(cell => doorAt(world, cell)), [at(3, 0), at(5, 0)].map(position => ({ position, byHand: false, leaf: west, turned: west })))
  assert.deepEqual([doorAt(world, at(4, 0)), doorAt(world, { x: 900, y: FLOOR, z: 0 })], [undefined, undefined])
})
