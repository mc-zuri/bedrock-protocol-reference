import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BedrockPhysicsEngine } from '../physics/bedrock.ts'
import { BlockLayer, type BlockFace } from '../protocol/enums.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { own, slotKey } from '../state/inventory.ts'
import { abilitiesIn } from '../state/player.ts'
import { columnAt, setBlock } from '../state/world.ts'
import { entityOf, itemStates, joined } from '../../test/support/fake.ts'
import { add, directionOf } from './look.ts'
import type { GotoOptions } from './walking.ts'

const FLOOR = 100
const at = (x: number, z: number, up = 1): Vec3 => ({ x, y: FLOOR + up, z })

/** The player stands at 0 0 on a floor of stone, or on what `floor` gives. */
function walking (version = '1.21.42', floor: (x: number, z: number) => string | undefined = () => 'stone', physics = new BedrockPhysicsEngine()) {
  const game = joined(version, { physics }), { connection, clock, client } = game, { state, state: { world, globals: { registry } } } = client
  const id = (name: string) => registry.blocksByName[name]!.defaultState!
  const put = ({ x, y, z }: Vec3, name: string) => { setBlock(world, { x, y, z }, id(name)) }
  for (let x = -1; x < 2; x++) for (let z = -1; z < 2; z++) columnAt(world, x, z)
  for (let x = -16; x < 32; x++) for (let z = -16; z < 32; z++) { const name = floor(x, z); if (name) put(at(x, z, 0), name) }
  physics.reset({ position: { x: 0.5, y: FLOOR + 1, z: 0.5 }, velocity: { x: 0, y: 0, z: 0 }, onGround: true, collidedVertically: true, collidedHorizontally: false })
  connection.emit('spawn')
  /** Goes there, and gives the cell that the player is in then; `each` is called in every tick. */
  const go = async (to: Vec3, options?: GotoOptions, each: (tick: number) => void = () => {}) => {
    let ended = false
    const going = client.player.goto(to, options).finally(() => { ended = true })
    going.catch(() => {})
    for (let tick = 0; tick < 1500 && !ended; tick++) {
      each(tick)
      // what comes from a server is done before the next tick
      await new Promise(setImmediate)
      await clock.tick()
    }
    await going
    const { x, y, z } = client.player.position
    return [Math.floor(x), Math.round((y - FLOOR) * 100) / 100, Math.floor(z)]
  }
  const update = (position: Vec3, name: string) => { connection.receive('update_block', { position, block_runtime_id: id(name) }) }
  return { ...game, state, put, go, update }
}

for (const version of ['1.16.201', '1.19.1', '1.21.42', '1.26.70']) {
  test(`${version}: around a wall, up and down, through water, and back`, async () => {
    const { put, go, client } = walking(version, (x, z) => x > 4 && x < 9 && z >= 0 && z < 6 ? 'water' : 'stone')
    for (let z = -16; z < 9; z++) for (const up of [1, 2]) put(at(3, z, up), 'stone')
    for (let x = 5; x < 9; x++) for (let z = 0; z < 6; z++) { put(at(x, z, -1), 'water'); put(at(x, z, -2), 'stone') }
    for (const [x, up] of [[10, 1], [11, 1], [11, 2]] as const) put(at(x, 3, up), 'stone')
    assert.deepEqual(await go(at(6, 10)), [6, 1, 10])
    assert.deepEqual(await go(at(11, 3, 3)), [11, 3, 3])
    const [x, , z] = await go(at(7, 3, 0))
    assert.deepEqual([x, z], [7, 3])
    assert.deepEqual(await go(at(0, 0)), [0, 1, 0])
    assert.deepEqual([Object.values(client.state.input.held).some(Boolean), client.problems], [false, []])
  })
}

test('it is enough to come near, and nothing is to do for who is there', async () => {
  const { go, client } = walking()
  const [x = 0] = await go(at(10, 0), { range: 3 })
  assert.ok(x >= 7 && x < 9, `${x}`)
  const { tick } = client.state.player
  await go(at(10, 0), { range: 3 })
  assert.ok(client.state.player.tick - tick < 3n)
})

test('a slab and a carpet are stood on', async () => {
  const { put, go, client, state } = walking()
  put(at(4, 0), 'smooth_stone_slab')
  put(at(8, 0), 'red_carpet')
  assert.deepEqual(await go(at(4, 0)), [4, 1.5, 0])
  assert.deepEqual(await go(at(8, 0)), [8, 1.06, 0])
  // one with water in it
  put(at(8, 4), 'smooth_stone_slab')
  setBlock(state.world, at(8, 4), state.globals.registry.blocksByName['water']!.defaultState!, BlockLayer.Liquid)
  assert.deepEqual((await go(at(8, 4))).filter((_, i) => i !== 1), [8, 4])
  assert.deepEqual(client.problems, [])
})

test('along a way one block wide with corners, over lava', async () => {
  const way = (x: number, z: number) => (z === 0 && x >= -1 && x <= 5) || (x === 5 && z >= 0 && z <= 5) || (z === 5 && x >= 5 && x <= 10)
  const { go, client } = walking('1.21.42', (x, z) => way(x, z) ? 'stone' : 'lava')
  let lowest = Infinity
  assert.deepEqual(await go(at(10, 5), {}, () => { lowest = Math.min(lowest, client.player.position.y) }), [10, 1, 5])
  assert.ok(lowest >= FLOOR + 1, `${lowest}`)
})

test('a search that takes many ticks finds the same, and the player waits for it', async () => {
  for (const cells of [1, 2, 3, 5, 8, 13, 50]) {
    const { put, go, client } = walking()
    await go(at(0, 0))
    client.player['walker']!.bot.pathfinder.tickNodes = cells
    // a wall with one gap, and a slab in it
    for (let z = -6; z < 7; z++) for (const up of [1, 2]) if (z !== 4) put(at(3, z, up), 'stone')
    for (let x = -4; x < 9; x++) for (const z of [-7, 7]) for (const up of [1, 2]) put(at(x, z, up), 'stone')
    for (let z = -6; z < 7; z++) for (const x of [-4, 8]) for (const up of [1, 2]) put(at(x, z, up), 'stone')
    put(at(3, 4), 'smooth_stone_slab')
    assert.deepEqual(await go(at(6, 0)), [6, 1, 0], `${cells} a tick`)
    assert.deepEqual(await go(at(3, 4)), [3, 1.5, 4], `${cells} a tick`)
    const { position: { x, z } } = client.player
    await assert.rejects(go(at(-3, 0, 6)), /There is no way/)
    assert.ok(Math.hypot(client.player.position.x - x, client.player.position.z - z) < 0.05, `${cells} a tick`)
  }
})

test('nothing on the way hurts', async () => {
  for (const name of ['fire', 'lava', 'cactus', 'magma', 'campfire', 'web', 'sweet_berry_bush', 'portal']) {
    const { put, go, client } = walking(), cells = new Set<string>()
    // a row of it with one gap, far off
    for (let z = -16; z < 32; z++) if (z !== 8) put(at(3, z, name === 'magma' ? 0 : 1), name)
    assert.deepEqual(await go(at(6, 0), {}, () => { const { x, z } = client.player.position; if (Math.floor(x) === 3) cells.add(String(Math.floor(z))) }), [6, 1, 0], name)
    assert.deepEqual([...cells], ['8'], name)
  }
})

test('down as far as it does no harm, and not over a fence', async () => {
  const { put, go } = walking('1.21.42', (x, z) => Math.abs(x) < 3 && Math.abs(z) < 3 ? 'stone' : undefined)
  for (let x = 3; x < 6; x++) for (let z = -2; z < 3; z++) { put(at(x, z, -3), 'stone'); put(at(-x, z, -4), 'stone') }
  await assert.rejects(go(at(-4, 0, -3)), { code: 'not_possible', message: 'There is no way to -4 97 0' })
  assert.deepEqual(await go(at(4, 0, -2)), [4, -2, 0])
  const pen = walking()
  for (let i = -2; i < 3; i++) for (const [x, z] of [[i, -2], [i, 2], [-2, i], [2, i]] as const) pen.put(at(x, z), 'oak_fence')
  await assert.rejects(pen.go(at(5, 0)), /There is no way/)
})

test('over gaps, when it may', async () => {
  for (const version of ['1.16.201', '1.21.42', '1.26.70']) {
    for (const gap of [1, 2, 3]) {
      const { go } = walking(version, x => x < 4 || x >= 4 + gap ? 'stone' : undefined), to = at(12, 0)
      await assert.rejects(go(to), /There is no way/)
      if (gap > 1) await assert.rejects(go(to, { jumpGaps: true, sprint: false }), /There is no way/)
      assert.deepEqual(await go(to, { jumpGaps: true }), [12, 1, 0], `${version}: ${gap}`)
    }
  }
})

test('as deep as it may, and without sprinting', async () => {
  const { put, go, state } = walking('1.21.42', (x, z) => Math.abs(x) < 3 && Math.abs(z) < 3 ? 'stone' : undefined)
  for (let x = 3; x < 6; x++) for (let z = -2; z < 3; z++) { put(at(x, z, -2), 'stone'); put(at(-x, z, -6), 'stone') }
  await assert.rejects(go(at(4, 0, -1), { maxDrop: 1 }), /There is no way/)
  let sprints = false
  assert.deepEqual(await go(at(-4, 0, -5), { maxDrop: 6, sprint: false }, () => { sprints ||= state.input.held.sprint }), [-4, -5, 0])
  assert.equal(sprints, false)
})

test('around entities, when it is to, and it tells the way', async () => {
  const cow = entityOf('cow', 20n, { position: { x: 5.5, y: FLOOR + 1, z: 0.5 }, metadata: new Map([['boundingbox_width', 0.9], ['boundingbox_height', 1.3]]) })
  for (const avoidEntities of [false, true]) {
    const { go, client } = walking(), ways: Array<{ path: Vec3[], isComplete: boolean }> = []
    client.state.entities.set(5n, cow)
    // the size of this one is not known
    client.state.entities.set(6n, entityOf('cow', 21n, { position: { x: 5.5, y: FLOOR + 1, z: 8.5 } }))
    client.events.on('pathChange', way => ways.push(way))
    await go(at(10, 0), { avoidEntities })
    assert.equal(ways[0]!.path.some(({ x, z }) => Math.floor(x) === 5 && Math.floor(z) === 0), !avoidEntities)
    assert.deepEqual([ways[0]!.isComplete, ways[0]!.path.at(-1), ways.at(-1)], [true, { x: 10.5, y: FLOOR + 1, z: 0.5 }, { path: [], isComplete: false }])
  }
})

/** The server breaks what the player digs, or puts it back. */
function breaking ({ state, update, connection }: ReturnType<typeof walking>, becomes = 'air') {
  const dug: string[] = [], due: Array<() => void> = []
  return { dug, each: () => {
    due.shift()?.()
    const { digging } = state.player
    // in creative it is over within the tick
    const creative = connection.sent.splice(0).flatMap(({ name, params }) => name === 'player_action' && 'action' in params && params.action === 'creative_player_destroy_block' ? [params.position as Vec3] : [])
    const position = creative[0] ?? (digging?.stage === 'end' ? digging.position : undefined)
    if (!position) return
    const { x, y, z } = position
    dug.push(`${x} ${y - FLOOR} ${z}`)
    due.push(() => {}, () => { update(position, 'air'); if (becomes !== 'air') update(position, becomes) })
  } }
}
/** The player has so many blocks, and the server puts them where they are clicked to, or never does. */
function building (game: ReturnType<typeof walking>, name = 'dirt', count = 64, puts = true) {
  const { state, connection, update } = game, built: string[] = [], due: Array<() => void> = []
  state.globals.items.register(itemStates([name]))
  state.inventory.apply([['hotbar 0', undefined], ['inventory 5', { name, count, metadata: 0, stackId: 9, blockId: state.globals.registry.blocksByName[name]!.defaultState! }]])
  return { built, each: () => {
    due.shift()?.()
    for (const { name: said, params } of connection.sent.splice(0)) {
      const { transaction } = params as { transaction?: { transaction_type: string, transaction_data: { action_type: string, block_position: Vec3, face: number } } }
      if (said !== 'inventory_transaction' || transaction?.transaction_type !== 'item_use' || transaction.transaction_data.action_type !== 'click_block') continue
      const { block_position: against, face } = transaction.transaction_data, { x, y, z } = add(against, directionOf(face as BlockFace))
      built.push(`${x} ${y - FLOOR} ${z}`)
      due.push(() => {}, () => { update({ x, y, z }, puts ? name : 'air') })
    }
  } }
}
/** A wall all around, `thick` blocks of it, from under the floor to over the head. */
const wall = (put: (at: Vec3, name: string) => void, name: string, thick = 1) => {
  for (let deep = 3; deep < 3 + thick; deep++) for (let i = -deep; i <= deep; i++) for (let up = 0; up < 5; up++) for (const [x, z] of [[i, -deep], [i, deep], [-deep, i], [deep, i]] as const) put(at(x, z, up), name)
}

test('through a wall, when it may dig', async () => {
  for (const version of ['1.16.201', '1.19.1', '1.21.42', '1.26.70']) {
    const game = walking(version), { put, go, client } = game, { dug, each } = breaking(game)
    wall(put, 'dirt', 2)
    if (version === '1.21.42') await assert.rejects(go(at(8, 0)), /There is no way/)
    assert.deepEqual(await go(at(8, 0), { dig: true }, each), [8, 1, 0], version)
    assert.deepEqual([dug.toSorted(), client.problems], [['3 1 0', '3 2 0', '4 1 0', '4 2 0'], []], version)
  }
})

test('out of a wall on each side', async () => {
  for (const to of [at(8, 0), at(-8, 0), at(0, 8), at(0, -8)]) {
    const game = walking(), { put, go } = game, { dug, each } = breaking(game)
    wall(put, 'dirt')
    assert.deepEqual(await go(to, { dig: true }, each), [to.x, 1, to.z])
    assert.equal(dug.length, 2)
  }
})

test('down and up through the ground, and at once in creative', async () => {
  const game = walking('1.21.42', () => 'dirt'), { put, go, state } = game, { each } = breaking(game)
  for (let x = -4; x < 12; x++) for (let z = -4; z < 5; z++) for (let up = -5; up < 0; up++) put(at(x, z, up), 'dirt')
  assert.deepEqual(await go(at(3, 0, -3), { dig: true }, each), [3, -3, 0])
  assert.deepEqual(await go(at(9, 0), { dig: true }, each), [9, 1, 0])
  state.player.gameMode = 'creative'
  assert.deepEqual(await go(at(4, 2, -2), { dig: true }, each), [4, -2, 2])
})

test('it takes the best tool, and digs neither chests nor next to lava nor under sand', async () => {
  const game = walking(), { put, go, client, state } = game, { dug, each } = breaking(game)
  state.globals.items.register(itemStates(['iron_shovel']))
  state.inventory.apply([['inventory 4', { name: 'iron_shovel', count: 1, metadata: 0, stackId: 9 }]])
  wall(put, 'dirt')
  for (let z = -2; z < 3; z++) put(at(3, z, 2), 'chest')
  for (let x = -2; x < 3; x++) { put(at(x, -3, 3), 'sand'); put(at(x, 4, 2), 'lava') }
  for (let z = -2; z < 2; z++) put(at(-3, z), 'cactus')
  assert.deepEqual(await go(at(8, 0), { dig: true }, each), [8, 1, 0])
  assert.deepEqual([dug.toSorted(), client.player.equipment.mainhand?.name], [['-3 1 2', '-3 2 2'], 'iron_shovel'])
})

test('it digs no block that never breaks, and none that comes back again and again', async () => {
  const hard = walking()
  wall(hard.put, 'bedrock')
  for (let x = -2; x < 3; x++) for (let z = -2; z < 3; z++) { hard.put(at(x, z, 0), 'bedrock'); hard.put(at(x, z, 4), 'bedrock') }
  await assert.rejects(hard.go(at(8, 0), { dig: true }), /There is no way/)
  const game = walking(), { dug, each } = breaking(game, 'dirt')
  wall(game.put, 'dirt')
  await assert.rejects(game.go(at(8, 0), { dig: true }, each), { code: 'not_possible', message: /gets stuck/ })
  assert.ok(dug.length < 40, `${dug.length}`)
})

test('it lets go of the block when it is cancelled', async () => {
  const game = walking(), { go, client, state } = game, stops = new AbortController()
  wall(game.put, 'stone')
  await assert.rejects(go(at(8, 0), { dig: true, signal: stops.signal }, () => { if (state.player.digging?.stage === 'go on') stops.abort() }), { code: 'cancelled' })
  await game.clock.tick(3)
  assert.deepEqual([state.player.digging, client.player['walker']!['hands'].work], [undefined, undefined])
})

test('over a gap and up a pillar, when it may build', async () => {
  for (const version of ['1.16.201', '1.19.1', '1.21.42', '1.26.70']) {
    const game = walking(version, x => x < 3 || x > 6 ? 'stone' : undefined), { go, client } = game, { built, each } = building(game)
    if (version === '1.21.42') await assert.rejects(go(at(9, 0)), /There is no way/)
    assert.deepEqual(await go(at(9, 0), { build: 'dirt' }, each), [9, 1, 0], version)
    assert.deepEqual([built, client.problems], [['3 0 0', '4 0 0', '5 0 0', '6 0 0'], []], version)
    assert.deepEqual(await go(at(9, 0, 4), { build: 'dirt' }, each), [9, 4, 0], version)
    assert.deepEqual([built.slice(4), client.problems], [['9 1 0', '9 2 0', '9 3 0'], []], version)
  }
})

test('from a block that opens when it is clicked', async () => {
  const game = walking('1.21.42', x => x < 2 || x > 4 ? 'stone' : x === 2 ? 'crafting_table' : undefined), { state } = game, { built, each } = building(game)
  let ticks = 0
  assert.deepEqual(await game.go(at(7, 0), { build: 'dirt' }, () => {
    each()
    // the server says it some ticks later
    ticks = state.input.held.sneak ? ticks + 1 : 0
    state.player.flags.sneaking = ticks > 12
  }), [7, 1, 0])
  assert.deepEqual(built, ['3 0 0', '4 0 0'])
})

test('it builds with what it is to, while there is some, and not with what falls', async () => {
  const gap = () => walking('1.21.42', x => x < 3 || x > 6 ? 'stone' : undefined)
  for (const [name, count, build] of [['dirt', 3, 'dirt'], ['sand', 64, 'sand'], ['dirt', 64, /stone/]] as const) {
    const game = gap(), { built, each } = building(game, name, count)
    await assert.rejects(game.go(at(9, 0), { build }, each), /There is no way/, name)
    assert.deepEqual(built, [])
  }
  const game = gap(), { each } = building(game, 'dirt', 64, false)
  await assert.rejects(game.go(at(9, 0), { build: 'dirt' }, each), { code: 'not_possible', message: /gets stuck/ })
  assert.equal(Object.values(game.state.input.held).some(Boolean), false)
})

test('through a gate, when it may open it', async () => {
  for (const version of ['1.16.201', '1.19.1', '1.21.42', '1.26.70']) {
    const game = walking(version), { go, put, state, connection, client } = game, { blocksByName, blockStatesByStateId } = state.globals.registry
    put(at(3, 0), 'fence_gate')
    const { minStateId, maxStateId } = blocksByName['fence_gate']! as unknown as { minStateId: number, maxStateId: number }
    const open = Array.from({ length: maxStateId - minStateId + 1 }, (_, i) => minStateId + i).find(id => Number((blockStatesByStateId[id]!.states as Record<string, { value: unknown }>)['open_bit']!.value))!
    for (let up = 1; up < 4; up++) for (let i = -3; i < 4; i++) for (const [x, z] of [[i, -3], [i, 3], [-3, i], [3, i]] as const) if (x !== 3 || z) put(at(x, z, up), 'cobblestone_wall')
    await assert.rejects(go(at(8, 0)), /There is no way/)
    let clicks = 0, opens = true
    const each = () => {
      for (const { name, params } of connection.sent.splice(0)) {
        if (name !== 'inventory_transaction' || !JSON.stringify(params, (_, value: unknown) => typeof value === 'bigint' ? String(value) : value).includes('"click_block"')) continue
        clicks++
        if (opens) connection.receive('update_block', { position: at(3, 0), block_runtime_id: open })
      }
    }
    opens = false
    await assert.rejects(go(at(8, 0), { openGates: true }, each), /gets stuck/)
    opens = true
    clicks = 0
    assert.deepEqual(await go(at(8, 0), { openGates: true }, each), [8, 1, 0], version)
    assert.deepEqual([clicks, client.problems], [1, []], version)
    // it is open now
    assert.deepEqual(await go(at(0, 0)), [0, 1, 0], version)
  }
})

for (const version of ['1.16.201', '1.19.1', '1.21.42', '1.26.70']) {
  test(`${version}: over a lake in a boat, and back in the same one`, async () => {
    const game = walking(version, x => x > 3 && x < 18 ? 'water' : 'stone'), { go, put, state, connection, client } = game
    for (let x = 4; x < 18; x++) for (let z = -16; z < 32; z++) { put(at(x, z, -1), 'water'); put(at(x, z, -2), 'stone') }
    state.globals.items.register(itemStates(['oak_boat']))
    state.inventory.apply([[slotKey(own(3)), { name: 'oak_boat', count: 1, metadata: 0, stackId: 5 }]])
    let boats = 0, rides = 0
    const each = () => {
      if (state.player.riding) rides++
      for (const { name, params } of connection.sent.splice(0)) {
        if (name !== 'inventory_transaction') continue
        const { transaction: { transaction_type: type, transaction_data: data } } = params as { transaction: { transaction_type: string, transaction_data: { action_type: string, block_position: Vec3 } } }
        if (type === 'item_use' && data.action_type === 'click_block') {
          const { x, y, z } = data.block_position
          boats++
          state.inventory.apply([[slotKey(own(state.player.selected)), undefined]])
          connection.receive('add_entity', { unique_id: 90n, runtime_id: 90n, entity_type: 'minecraft:boat', position: { x: x + 0.5, y: y + 1.2, z: z + 0.5 }, velocity: { x: 0, y: 0, z: 0 }, pitch: 0, yaw: 0, head_yaw: 0, body_yaw: 0, attributes: [], metadata: [], properties: { ints: [], floats: [] }, links: [] })
        } else if (type === 'item_use_on_entity') connection.receive('set_entity_link', { link: { ridden_entity_id: 90n, rider_entity_id: state.player.uniqueId, type: 1, immediate: false, rider_initiated: true, angular_velocity: 0 } })
      }
    }
    assert.deepEqual(await go(at(22, 0), { boats: true }, each), [22, 1, 0])
    assert.ok(rides > 20, `${rides}`)
    assert.deepEqual(await go(at(0, 0), { boats: true }, each), [0, 1, 0])
    assert.deepEqual([boats, state.player.riding, client.problems], [1, undefined, []])
    // only a swimmer gets to a place in the water
    const [x, , z] = await go(at(8, 0, 0), { boats: true }, each)
    assert.deepEqual([x, z, state.player.riding], [8, 0, undefined])
    // who sits in a boat does not walk without one, nor when it does not steer
    for (const [driver, options] of [[true, {}], [false, { boats: true }]] as const) {
      state.player.riding = { entityId: 90n, driver, angularVelocity: 0 }
      await assert.rejects(go(at(0, 0), options), /rides something/)
    }
    state.player.riding = { entityId: 91n, driver: true, angularVelocity: 0 }
    await assert.rejects(go(at(0, 0), { boats: true }), /rides something/)
  })
}

test('a boat goes on the water away from the bank, and the player gives up when the server takes none', async () => {
  for (const [side, lake, to] of [['x', (x: number) => x > 3 && x < 18, at(22, 0)], ['x', (x: number) => x < -3 && x > -14, at(-16, 0)], ['z', (_: number, z: number) => z > 3 && z < 18, at(0, 22)], ['z', (_: number, z: number) => z < -3 && z > -14, at(0, -16)]] as const) {
    const { go, put, state, connection } = walking('1.21.42', (x, z) => lake(x, z) ? 'water' : 'stone')
    for (let x = -16; x < 32; x++) for (let z = -16; z < 32; z++) if (lake(x, z)) { put(at(x, z, -1), 'water'); put(at(x, z, -2), 'stone') }
    state.globals.items.register(itemStates(['oak_boat']))
    state.inventory.apply([[slotKey(own(3)), { name: 'oak_boat', count: 1, metadata: 0, stackId: 5 }]])
    const points: number[] = []
    const each = () => {
      for (const { name, params } of connection.sent.splice(0)) {
        const { transaction } = params as { transaction?: { transaction_type: string, transaction_data: { click_pos: Vec3 } } }
        if (name === 'inventory_transaction' && transaction?.transaction_type === 'item_use') points.push(Math.round(transaction.transaction_data.click_pos[side] * 10) / 10)
      }
    }
    await assert.rejects(go(to, { boats: true }, each), /gets stuck/)
    assert.deepEqual(new Set(points), new Set([to[side] > 0 ? 0.8 : 0.2]))
  }
})

for (const version of ['1.16.201', '1.19.1', '1.21.42', '1.26.70']) {
  test(`${version}: it flies over a wall, into the air and down again, when it may`, async () => {
    const { go, put, state: { player }, client } = walking(version), over = at(8, 0)
    for (let z = -16; z < 32; z++) for (let up = 1; up < 7; up++) put(at(4, z, up), 'stone')
    await assert.rejects(go(over, { fly: true }), /There is no way/)
    player.gameMode = 'creative'
    Object.assign(player.abilities, abilitiesIn('creative'))
    await assert.rejects(go(over), /There is no way/)
    assert.deepEqual([await go(over, { fly: true }), player.abilities.flying], [[8, 1, 0], false])
    const [x, y = 0, z] = await go(at(12, 3, 9), { fly: true })
    assert.deepEqual([x, z, player.abilities.flying], [12, 3, true])
    assert.ok(y >= 8.5 && y < 10, `${y}`)
    await assert.rejects(go(over), /flies/)
    assert.deepEqual([await go(at(0, 0), { fly: true }), player.abilities.flying, client.problems], [[0, 1, 0], false, []])
  })
}

/** The player on a tower, with an elytra; the server knows at once that it glides. */
function gliding (version: string, height: number, floor: (x: number) => string | undefined = () => 'stone', rockets = 0) {
  const physics = new BedrockPhysicsEngine(), game = walking(version, floor, physics), { put, state, connection } = game
  const all = (name: (x: number) => string | undefined) => { for (let x = -16; x < 96; x++) for (let z = -16; z < 32; z++) put(at(x, z, 0), name(x) ?? 'air') }
  for (let x = -1; x < 6; x++) for (let z = -1; z < 2; z++) columnAt(state.world, x, z)
  all(floor)
  for (let x = -16; x < 96; x += 16) for (const z of [-16, 0, 16]) for (let up = 4; up < 80; up += 16) { put(at(x, z, up), 'stone'); put(at(x, z, up), 'air') }
  for (let up = 1; up <= height; up++) put(at(0, 0, up), 'stone')
  physics.reset({ position: { x: 0.5, y: FLOOR + 1 + height, z: 0.5 }, velocity: { x: 0, y: 0, z: 0 }, onGround: true, collidedVertically: true, collidedHorizontally: false })
  state.globals.items.register(itemStates(['elytra', 'firework_rocket']))
  state.inventory.apply([['armor 1', { name: 'elytra', count: 1, metadata: 0, stackId: 7 }], ['inventory 5', rockets ? { name: 'firework_rocket', count: rockets, metadata: 0, stackId: 8 } : undefined]])
  const seen = { glides: 0, rockets: [] as number[], fastest: 0 }
  const each = () => {
    const { elytraFlying = false, vel } = (physics as unknown as { body: { elytraFlying?: boolean, vel: Vec3 } }).body
    state.player.flags.gliding = elytraFlying
    if (elytraFlying) { seen.glides++; seen.fastest = Math.min(seen.fastest, vel.y) }
    for (const { name, params } of connection.sent.splice(0)) if (name === 'inventory_transaction' && JSON.stringify(params, (_, value: unknown) => typeof value === 'bigint' ? String(value) : value).includes('"click_air"')) seen.rockets.push(Number(state.player.tick))
  }
  return { ...game, seen, each, all }
}

for (const version of ['1.16.201', '1.19.1', '1.21.42', '1.26.70']) {
  test(`${version}: it glides down from a tower, and lands softly`, async () => {
    const { go, each, seen, client, state } = gliding(version, 30)
    await assert.rejects(go(at(28, 3)), /There is no way/)
    assert.deepEqual(await go(at(28, 3), { glide: true }, each), [28, 1, 3])
    assert.ok(seen.glides > 50 && seen.fastest > -0.5, JSON.stringify(seen))
    assert.deepEqual([client.problems, Object.values(state.input.held).some(Boolean)], [[], false])
  })
}

test('it crosses a gap with rockets', async () => {
  const { go, each, seen } = gliding('1.21.42', 0, x => x < 10 || x > 60 ? 'stone' : undefined, 5)
  assert.deepEqual(await go(at(80, 5), { glide: true }, each), [80, 1, 5])
  assert.ok(seen.rockets.length > 0 && seen.rockets.length < 5, JSON.stringify(seen))
  // it gives the server the time to show the rocket before it uses another one
  const old = gliding('1.16.201', 0, x => x < 10 || x > 60 ? 'stone' : undefined, 5)
  await assert.rejects(old.go(at(80, 5), { glide: true, ticks: 40 }, old.each))
  assert.ok(old.seen.rockets.length > 1 && old.seen.rockets.every((tick, i, all) => !i || tick - all[i - 1]! >= 10), JSON.stringify(old.seen))
})

test('without an elytra it walks', async () => {
  assert.deepEqual(await walking().go(at(5, 0), { glide: true }), [5, 1, 0])
})

test('a rocket waits until the server knows of the glide, and the way ends while one is still brought to the hand', async () => {
  const { go, each, seen, state } = gliding('1.21.42', 0, x => x < 10 || x > 60 ? 'stone' : undefined, 5)
  await go(at(80, 5), { glide: true }, () => { each(); if (seen.glides < 5) state.player.flags.gliding = false })
  assert.ok(seen.rockets.length > 0)
  const far = gliding('1.21.42', 0, x => x < 10 || x > 60 ? 'stone' : undefined, 5)
  far.state.inventory.apply([['inventory 20', { name: 'firework_rocket', count: 5, metadata: 0, stackId: 8 }], ['inventory 5', undefined]])
  await assert.rejects(far.go(at(80, 5), { glide: true, ticks: 10 }), { code: 'timeout' })
  assert.ok(far.connection.sent.some(({ name, params }) => name === 'interact' && 'action_id' in params && params.action_id === 'open_inventory'))
})

test('a glide that has lost its landing goes on, and the player walks on from where it comes down', async () => {
  const { go, each, all, seen } = gliding('1.21.42', 20)
  assert.deepEqual(await go(at(60, 3), { glide: true }, tick => {
    each()
    if (tick === 30) all(() => 'air')
    if (tick === 40) all(() => 'stone')
  }), [60, 1, 3])
  assert.ok(seen.glides > 30)
})

test('it looks for another way when a block comes into this one', async () => {
  const { go, update } = walking('1.21.42', (_, z) => Math.abs(z) < 3 ? 'stone' : undefined)
  assert.deepEqual(await go(at(12, 0), {}, tick => {
    if (tick === 10) for (const z of [-2, -1, 0, 1]) for (const up of [1, 2]) update(at(8, z, up), 'stone')
  }), [12, 1, 0])
  await assert.rejects(go(at(0, 0), {}, tick => { if (tick === 5) for (const up of [1, 2]) update(at(8, 2, up), 'stone') }), /There is no way to 0 101 0/)
})

test('it lets go of the keys when it is cancelled, or out of time', async () => {
  const { go, state, clock, client } = walking(), stops = new AbortController()
  await assert.rejects(go(at(20, 0), { signal: stops.signal }, tick => { if (tick === 10) { assert.equal(state.input.held.forward, true); stops.abort() } }), { code: 'cancelled' })
  assert.equal(Object.values(state.input.held).some(Boolean), false)
  await clock.tick(20)
  const { x } = client.player.position
  assert.ok(x > 1 && x < 10, `${x}`)
  await assert.rejects(go(at(20, 0), { ticks: 10 }), { code: 'timeout' })
  assert.deepEqual(await go(at(20, 0)), [20, 1, 0])
})

test('who does not get on is stuck', async () => {
  class Held extends BedrockPhysicsEngine {
    override step (...args: Parameters<BedrockPhysicsEngine['step']>) {
      const { body } = this.foresee(), { x, y, z } = body.pos, fields = super.step(...args)
      body.pos.set(x, y, z)
      return fields
    }
  }
  const { go } = walking('1.21.42', undefined, new Held())
  await assert.rejects(go(at(5, 0)), { code: 'not_possible', message: 'The player gets stuck on the way to 5 101 0' })
})

test('a ladder is a way neither up nor over', async () => {
  for (const version of ['1.16.201', '1.21.42']) {
    const { put, go } = walking(version)
    for (let up = 1; up < 5; up++) { put(at(4, 0, up), 'stone'); put(at(3, 0, up), 'ladder') }
    await assert.rejects(go(at(4, 0, 5)), /There is no way/, version)
  }
})

test('not without physics, and not for who can not walk', async () => {
  const still = joined()
  await assert.rejects(still.client.player.goto(at(5, 0)), { code: 'not_possible', message: /no physics/ })
  const { go, state, state: { player, screen } } = walking()
  await assert.rejects(go(at(500, 0)), { code: 'not_possible', message: 'The server has not sent the world at 500 101 0' })
  screen.window = { id: 5, type: 'container', data: {}, filled: true }
  await assert.rejects(go(at(5, 0)), /Close the screen container first/)
  screen.window = undefined
  for (const [known, message] of [[{ dead: {} }, /is dead/], [{ bed: at(0, 0) }, /sleeps/], [{ riding: {} }, /rides/], [{ abilities: { ...player.abilities, flying: true } }, /flies/]] as const) {
    const before = { ...player }
    // also when it happens on the way
    await assert.rejects(go(at(5, 0), {}, tick => { if (tick === 1) Object.assign(player, known) }), message)
    await assert.rejects(go(at(5, 0)), message)
    Object.assign(player, { dead: before.dead, bed: before.bed, riding: before.riding, abilities: before.abilities })
  }
  assert.equal(state.input.held.forward, false)
})

test('what the plugin fails at rejects the promise', async () => {
  const { go, client } = walking()
  await go(at(1, 0))
  const { bot } = client.player['walker']!
  bot.pathfinder.thinkTimeout = -1
  await assert.rejects(go(at(8, 0)), { code: 'not_possible', message: /too long to find/ })
  bot.blockAt = () => { throw new Error('broken') }
  await assert.rejects(go(at(8, 0)), /broken/)
  bot.once('physicsTick', () => { throw new Error('in the tick') })
  delete (bot as Partial<typeof bot>).blockAt
  await assert.rejects(go(at(8, 0)), /in the tick/)
  assert.equal(client.closed, undefined)
})
