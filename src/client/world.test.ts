import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client } from './client.ts'
import { ManualClock } from './clock.ts'
import { FakeConnection } from '../../test/support/fake-connection.ts'
import { itemStates } from '../../test/support/fake.ts'
import { VERSION } from '../../test/support/world.ts'
import { int } from '../protocol/nbt.ts'
import { columnAt, setBlock } from '../state/world.ts'

function playing () {
  const connection = new FakeConnection(), client = new Client(connection, VERSION, { clock: new ManualClock() })
  return { connection, client, world: client.world }
}

test('what a block has besides its states', () => {
  const { connection, client, world } = playing(), nbt = { type: 'compound', name: '', value: {} }, position = { x: 1, y: 2, z: 3 }
  connection.receive('block_entity_data', { position, nbt })
  client.step()
  assert.deepEqual([world.blockEntityAt(position), world.blockEntityAt({ x: 0, y: 0, z: 0 })], [nbt, undefined])
})

const AT = { x: 1, y: 100, z: 2 }

/** The player stands before a block of stone. */
function digging (version: string, start: object = {}) {
  const connection = new FakeConnection(), clock = new ManualClock(), client = new Client(connection, version, { clock }), { state } = client
  connection.receive('start_game', { entity_id: 1n, runtime_entity_id: 1n, player_gamemode: 'survival', itemstates: [], dimension: 'overworld', ...start })
  connection.emit('spawn')
  client.step()
  connection.sent.length = 0
  const id = (name: string) => state.globals.registry.blocksByName[name]?.defaultState ?? 0
  columnAt(state.world, 0, 0)
  setBlock(state.world, AT, id('stone'))
  /** The digging in each packet, without those that say nothing of it. */
  const said = () => connection.sent.flatMap(({ name, params }) => {
    if (name === 'player_action') return [(params as { action: string }).action]
    if (name === 'inventory_transaction') return ['transaction']
    if (name !== 'player_auth_input') return []
    const { block_action: actions, transaction } = params as { block_action?: Array<{ action: string }>, transaction?: object }
    return actions ? [actions.map(a => a.action).join('+') + (transaction ? '+transaction' : '')] : []
  })
  const update = (position: object, name: string) => { connection.receive('update_block', { position, coordinates: position, block_runtime_id: id(name) }) }
  const breaks = (ticks: number) => { connection.receive('level_event', { event: 'block_start_break', position: AT, data: Math.floor(65535 / ticks) }) }
  return { connection, clock, client, said, update, breaks }
}

test('dig: the server says how long it takes, and breaks the block', async () => {
  const { clock, client, said, update, breaks } = digging('1.21.42', { server_authoritative_block_breaking: true })
  const done = client.world.dig(AT)
  await clock.tick()
  breaks(3)
  await clock.tick()
  assert.deepEqual(said(), ['start_break'])
  await clock.tick(2)
  assert.deepEqual(said(), ['start_break', 'continue_break+predict_break', 'abort_break'])
  update(AT, 'air')
  await clock.tick()
  await done
  assert.equal(client.state.player.digging, undefined)
})

test('dig: a tool wears, and the hand is said when the server has answered', async () => {
  const { connection, clock, client, breaks } = digging('1.26.70', { server_authoritative_block_breaking: true })
  client.state.globals.items.register(itemStates(['iron_pickaxe']))
  client.state.inventory.apply([['inventory 0', { name: 'iron_pickaxe', count: 1, metadata: 0, stackId: 5 }]])
  await clock.tick()
  connection.sent.length = 0
  const done = client.world.dig(AT)
  await clock.tick()
  breaks(2)
  await clock.tick(2)
  const inputs = connection.sent.flatMap(({ name, params }) => name === 'player_auth_input' && 'item_stack_request' in params ? [params] : [])
  assert.deepEqual(inputs.map(({ item_stack_request: request }) => request?.actions), [[{ type_id: 'mine_block', legacy_type_id: 11, hotbar_slot: 0, predicted_durability: 1, network_id: 5 }]])
  assert.equal(connection.names().includes('mob_equipment'), false)
  connection.receive('item_stack_response', { responses: [{ status: 'ok', request_id: inputs[0]!.item_stack_request!.request_id, containers: [{ slot_type: { container_id: 'hotbar' }, slots: [{ slot: 0, hotbar_slot: 0, count: 1, item_stack_id: 5, custom_name: '', filtered_custom_name: '', durability_correction: 1 }] }] }] })
  connection.receive('update_block', { position: AT, coordinates: AT, block_runtime_id: client.state.globals.registry.blocksByName['air']!.defaultState! })
  await clock.tick()
  await done
  assert.deepEqual([connection.names().includes('mob_equipment'), client.state.inventory.slots.get('inventory 0')?.nbt?.value['Damage']], [true, int(1)])
})

test('dig: the client breaks the block when the server leaves it to the client', async () => {
  for (const [version, expected] of [
    ['1.18.0', ['start_break+crack_break', 'crack_break', 'stop_break+crack_break+transaction', 'abort_break']],
    ['1.16.201', ['start_break', 'continue_break', 'continue_break', 'stop_break', 'continue_break', 'transaction', 'abort_break']]
  ] as const) {
    const { clock, client, said, update, breaks } = digging(version)
    const done = client.world.dig(AT)
    await clock.tick()
    breaks(3)
    await clock.tick(5)
    assert.deepEqual(said(), expected, version)
    update(AT, 'air')
    await clock.tick()
    await done
  }
})

test('dig: at once in creative, and it lets go of a block that is gone before', async () => {
  const creative = digging('1.21.60', { server_authoritative_block_breaking: true, player_gamemode: 'creative' })
  const done = creative.client.world.dig(AT)
  await creative.clock.tick()
  creative.update(AT, 'air')
  await creative.clock.tick()
  await done
  assert.deepEqual(creative.said(), ['creative_player_destroy_block', 'start_break+predict_break', 'abort_break'])
  for (const known of [false, true]) {
    const { clock, client, said, update, breaks } = digging('1.21.42', { server_authoritative_block_breaking: true }), gone = client.world.dig(AT)
    await clock.tick()
    if (known) breaks(20)
    await clock.tick()
    update(AT, 'air')
    await clock.tick()
    await gone
    await clock.tick()
    assert.deepEqual(said(), ['start_break', 'abort_break'])
  }
})

test('dig: grass breaks at once, and a block that is let go says how much of it is broken', async () => {
  const { connection, clock, client, said, update, breaks } = digging('1.21.42', { server_authoritative_block_breaking: true })
  update(AT, 'short_grass')
  await clock.tick()
  const cut = client.world.dig(AT)
  await clock.tick()
  update(AT, 'stone')
  await clock.tick()
  await cut
  assert.deepEqual(said(), ['start_break+predict_break', 'abort_break'])
  const dug = client.world.dig(AT)
  await clock.tick()
  breaks(10)
  await clock.tick(4)
  update(AT, 'air')
  await clock.tick(2)
  await dug
  const faces = connection.sent.flatMap(({ name, params }) => name === 'player_auth_input' ? (params.block_action ?? []).filter(a => a.action === 'abort_break').map(a => a.face) : [])
  assert.deepEqual(faces, [0, 49])
})

test('dig: nothing there, two at once, and a server that does not answer', async () => {
  const { clock, client, said } = digging('1.21.42')
  await assert.rejects(client.world.dig({ ...AT, y: 101 }), /no block at 1 101 2/)
  await assert.rejects(client.world.dig({ ...AT, x: 100 }), /no block at 100 100 2/)
  const failed = assert.rejects(client.world.dig(AT), /Waited 100 ticks for the server to say how hard stone/)
  await assert.rejects(client.world.dig(AT), /digs already, at 1 100 2/)
  await clock.tick(client.limits.answer)
  await failed
  await clock.tick()
  assert.equal(said().at(-1), 'abort_break')
})

test('place: at the face that was clicked, or where grass gives way', async () => {
  for (const [face, at] of [[1, { x: 1, y: 101, z: 2 }], [4, { x: 0, y: 100, z: 2 }], [1, AT]] as const) {
    const { connection, clock, client, update } = digging('1.21.42')
    const placed = client.world.place(AT, face)
    assert.ok(connection.names().includes('inventory_transaction'))
    update(at, 'dirt')
    await clock.tick()
    assert.deepEqual([await placed, client.world.blockAt(at)], [at, 'dirt'])
  }
})

test('the time goes on until the game rule stops it, and the weather, the difficulty and the spawn point are what the server says', () => {
  const { connection, client, world } = playing()
  const receive = (name: Parameters<typeof connection.receive>[0], params: object) => { connection.receive(name, params); client.step() }
  const rule = (value: boolean) => { receive('game_rules_changed', { rules: [{ name: 'doDayLightCycle', type: 'bool', value }] }) }
  assert.deepEqual([world.time, world.timeOfDay, world.isRaining, world.isThundering, world.spawnPoint], [undefined, undefined, false, false, undefined])
  receive('set_time', { time: 30000 })
  client.state.player.tick += 10n
  assert.deepEqual([world.time, world.timeOfDay], [30010, 6010])
  rule(false)
  client.state.player.tick += 10n
  assert.equal(world.time, 30010)
  rule(true)
  client.state.player.tick += 10n
  assert.equal(world.time, 30020)
  receive('set_difficulty', { difficulty: 3 })
  receive('level_event', { event: 'start_rain', position: AT, data: 65535 })
  receive('level_event', { event: 'start_thunder', position: AT, data: 65535 })
  receive('set_spawn_position', { spawn_type: 'player', player_position: AT, world_position: { x: -2147483648, y: 0, z: 0 }, dimension: 0 })
  assert.deepEqual([world.difficulty, world.isRaining, world.isThundering, world.spawnPoint], ['hard', true, true, { position: AT, dimension: 0 }])
})

test('findBlocks and canSee: what is near, and what is behind another block', () => {
  const { client, world } = playing(), { state } = client, id = (name: string) => state.globals.registry.blocksByName[name]!.defaultState!
  const wall = { x: 8, y: 101, z: 11 }, behind = { x: 8, y: 101, z: 12 }, slab = { x: 8, y: 101, z: 5 }
  state.player.position = { x: 8.5, y: 101.62, z: 8.5 }
  assert.equal(world.canSee(wall), false)
  columnAt(state.world, 0, 0)
  for (const [at, name] of [[wall, 'stone'], [behind, 'stone'], [slab, 'dirt']] as const) setBlock(state.world, at, id(name))
  assert.deepEqual([world.findBlocks('stone', { count: 1 }), world.findBlock('stone', { around: behind }), world.findBlock('bedrock')], [[wall], behind, undefined])
  assert.deepEqual([wall, behind, slab, { x: 8, y: 101, z: 9 }].map(at => world.canSee(at)), [true, false, true, true])
})
