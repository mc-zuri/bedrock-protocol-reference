import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client } from '../client.ts'
import { ManualClock } from '../clock.ts'
import { entityOf, itemStates } from '../../../test/support/fake.ts'
import { FakeConnection } from '../../../test/support/fake-connection.ts'
import type { Vec3 } from '../../protocol/packets.ts'
import { blockKey, columnAt, setBlock } from '../../state/world.ts'
import { speedAt } from './mine.ts'

const NEAR = { x: 0, y: 101, z: 2 }, FAR = { x: 0, y: 101, z: 3 }

/** The player looks at two blocks of stone, one behind the other. */
function looking ({ version = '1.21.42', serverBreaks = true, mode = 'survival', time }: { version?: string, serverBreaks?: boolean, mode?: string, time?: () => number } = {}) {
  const connection = new FakeConnection(), clock = new ManualClock(), client = new Client(connection, version, { clock, time }), { state } = client
  connection.receive('start_game', { entity_id: 1n, runtime_entity_id: 1n, player_gamemode: mode, itemstates: [], dimension: 'overworld', player_position: { x: 0.5, y: 101.62, z: 0.5 }, server_authoritative_block_breaking: serverBreaks })
  connection.emit('spawn')
  client.step()
  columnAt(state.world, 0, 0)
  const put = (position: Vec3, name: string) => { connection.receive('update_block', { position, coordinates: position, block_runtime_id: state.globals.registry.blocksByName[name]!.defaultState!, layer: 0 }) }
  /** The nearer block takes so many ticks. */
  const takes = (ticks: 1 | 3) => {
    const [block, tool] = ticks === 1 ? ['netherrack', 'golden_pickaxe'] as const : ['dirt', 'iron_shovel'] as const
    put(NEAR, block)
    state.globals.items.register(itemStates([tool]))
    state.inventory.apply([['inventory 0', { name: tool, count: 1, metadata: 0, stackId: 5 }]])
    client.step()
    connection.sent.length = 0
  }
  put(NEAR, 'stone')
  put(FAR, 'stone')
  client.step()
  connection.sent.length = 0
  /** What each input says of blocks, with its tick from the first one. */
  const said = () => {
    const inputs = connection.sent.flatMap(({ name, params }) => name === 'player_auth_input' ? [params] : [])
    return inputs.flatMap(({ block_action: actions = [] }, i) => actions.length ? [`${i}: ${actions.map(a => `${String(a.action).replace('_break', '')} z${a.position?.z} ${a.face}`).join(', ')}`] : [])
  }
  const swings = () => connection.sent.flatMap(({ name, params }) => name === 'animate' ? [params.swing_source] : [])
  return { connection, clock, client, put, takes, said, swings }
}

test('until 1.20.80 the hand is heard on the block, each time after more than 200 ms', async () => {
  const heard = async (version: string, mode?: string) => {
    const { connection, clock, client } = looking({ version, ...(mode && { mode }) })
    client.input.attack(true)
    await clock.tick(11)
    let input = 0
    return connection.sent.flatMap(({ name, params }) => name === 'player_auth_input' ? (input++, []) : name === 'level_sound_event' ? [[input, params.sound_id, params.position, params.entity_type]] : [])
  }
  const middle = { x: 0.5, y: 101.5, z: 2.5 }
  assert.deepEqual(await heard('1.20.80'), [0, 5, 10].map(tick => [tick, 'Hit', middle, '']))
  assert.deepEqual((await heard('1.16.201')).map(([tick, sound]) => [tick, sound]), [[0, 1], [5, 1], [10, 1]])
  assert.deepEqual([await heard('1.21.42'), await heard('1.20.80', 'creative')], [[], []])
})

test('one block after another while the key is held, and what is broken of the last one', async () => {
  const { clock, client, put, takes, said, swings } = looking()
  takes(3)
  client.input.attack(true)
  await clock.tick()
  await clock.tick(3)
  put(NEAR, 'air')
  await clock.tick(5)
  await clock.tick(4)
  client.input.attack(false)
  await clock.tick(2)
  assert.deepEqual(said(), ['0: start z2 2', '2: continue z2 2, predict z2 2', '7: continue z3 2', '13: abort z3 3'])
  assert.deepEqual(new Set(swings()), new Set(['mine']))
})

test('the next block is begun 250 ms after the last one, however long the ticks are', async () => {
  let now = 0
  const { clock, client, put, takes, said } = looking({ time: () => now })
  const ticks = async (count: number, length: number) => { for (let i = 0; i < count; i++) { now += length; await clock.tick() } }
  takes(3)
  client.input.attack(true)
  await ticks(1, 10)
  await ticks(2, 10)
  put(NEAR, 'air')
  await ticks(26, 10)
  assert.deepEqual(said(), ['0: start z2 2', '2: continue z2 2, predict z2 2', '27: continue z3 2'])
})

test('after a block that takes one tick the next one is begun at once', async () => {
  const { clock, client, put, takes, said } = looking()
  takes(1)
  client.input.attack(true)
  await clock.tick()
  await clock.tick()
  put(NEAR, 'air')
  await clock.tick(2)
  assert.deepEqual(said(), ['0: start z2 2, continue z2 2, predict z2 2', '1: continue z3 2'])
})

test('a block that comes where one has been broken is broken too, also while the key is held', async () => {
  const { clock, client, put, takes, said } = looking()
  takes(1)
  client.input.attack(true)
  await clock.tick(2)
  put(NEAR, 'dirt')
  await clock.tick(2)
  assert.deepEqual(said().map(one => one.replace(/ \d(?=,|$)/g, '')), ['0: start z2, continue z2, predict z2', '1: continue z3', '2: continue z2'])
})

test('it goes on when the server breaks the block first, and stops when nothing is left', async () => {
  const { clock, client, put, said } = looking()
  client.input.attack(true)
  await clock.tick(2)
  put(NEAR, 'air')
  await clock.tick(2)
  put(FAR, 'air')
  await clock.tick(2)
  assert.deepEqual(said(), ['0: start z2 2', '2: continue z3 2', '4: abort z3 0'])
})

test('to a server that leaves it to the client the cracks are on the next block before it is begun', async () => {
  const { clock, client, takes, said } = looking({ version: '1.20.80', serverBreaks: false })
  takes(3)
  client.input.attack(true)
  await clock.tick()
  await clock.tick(9)
  assert.deepEqual(said().filter(line => !/^\d+: crack z2 2$/.test(line)), ['0: start z2 2, crack z2 2', '2: stop z2 2, crack z2 2', ...[3, 4, 5, 6].map(tick => `${tick}: crack z3 2`), '7: abort z2 0, start z3 2, crack z3 2', '8: crack z3 2', '9: crack z3 2'])
})

test('at once in creative, also when the key is up again before the tick; from 1.21.60 it lets go too', async () => {
  for (const [version, more] of [['1.21.50', []], ['1.21.60', ['1: abort z2 0']]] as const) {
    const { connection, clock, client, said } = looking({ version, mode: 'creative' })
    client.input.attack(true)
    client.input.attack(false)
    await clock.tick(3)
    assert.deepEqual(said(), ['0: start z2 2, predict z2 2', ...more])
    assert.ok(connection.names().includes('player_action'))
  }
})

test('an entity is hit once for each press, and a dig that goes on is left alone', async () => {
  const { connection, clock, client, said, swings } = looking(), { entities, player } = client.state
  entities.set(9n, entityOf('pig', 9n, { position: { x: 0.5, y: 101, z: 1.8 }, metadata: new Map([['boundingbox_width', 0.9], ['boundingbox_height', 0.9]]) }))
  client.input.attack(true)
  await clock.tick(3)
  const hits = connection.sent.flatMap(({ name, params }) => name === 'inventory_transaction' ? [(params as { transaction: { transaction_data: { action_type: string } } }).transaction.transaction_data.action_type] : [])
  assert.deepEqual([hits, swings(), said()], [['attack'], ['attack', 'attack'], []])
  entities.clear()
  player.digging = { position: FAR, face: 1, stage: 'go on' }
  await clock.tick()
  assert.equal(player.digging.position, FAR)
})

test('a block that the server does not break is broken again', async () => {
  const { clock, client, put, said } = looking({ version: '1.21.60', mode: 'creative' })
  put(FAR, 'air')
  client.input.attack(true)
  await clock.tick(22)
  assert.deepEqual(said(), ['0: start z2 2, predict z2 2', '1: abort z2 0', '20: start z2 2, predict z2 2', '21: abort z2 0'])
})

test('1.16.201 breaks a block a tick later, and while the hand rests the cracks are on the next one', async () => {
  const saidBy = async (version: string) => {
    const { connection, clock, client, put, takes } = looking({ version, serverBreaks: false })
    takes(3)
    client.input.attack(true)
    await clock.tick()
    await clock.tick(3)
    put(NEAR, 'air')
    await clock.tick(1)
    let input = 0
    return connection.sent.flatMap(({ name, params }) => {
      if (name === 'player_action') return [`${input} ${params.action} z${params.position.z}`]
      if (name !== 'player_auth_input') return []
      return [...(params.block_action ?? []).map(({ action, position }) => `${input} ${action} z${position?.z}`), ...(input++, [])]
    }).filter(said => /stop|z3/.test(said))
  }
  assert.deepEqual(await saidBy('1.16.201'), ['3 stop_break z0', '4 continue_break z3'])
  assert.deepEqual(await saidBy('1.17.40'), ['2 stop_break z2', '3 crack_break z3', '4 crack_break z3'])
})

test('how fast a block breaks that only the server knows, is what the server says', () => {
  const { client, client: { state: { world } } } = looking()
  world.registry.blockStatesByStateId[999_999] = { name: 'own:block', states: {} }
  setBlock(world, NEAR, 999_999)
  assert.equal(speedAt(client, NEAR), 0)
  world.breaking.set(blockKey(NEAR), 0.25)
  assert.deepEqual([speedAt(client, NEAR), speedAt(client, { x: 1000, y: 0, z: 0 })], [0.25, 0])
})

test('creative: the next block breaks after 250 ms, and for who moves after each block of the way', async () => {
  const { connection, clock, client, client: { state }, said } = looking({ version: '1.26.51', mode: 'creative' }), stone = state.globals.registry.blocksByName['stone']!.defaultState!
  columnAt(state.world, 0, 1)
  for (let z = 4; z < 30; z++) setBlock(state.world, { x: 0, y: 101, z }, stone)
  client.input.attack(true)
  await clock.tick(11)
  assert.deepEqual(said(), ['0: start z2 2, predict z2 2', '5: continue z3 2, predict z3 2', '10: continue z4 2, predict z4 2'])
  connection.sent.length = 0
  for (let i = 0; i < 8; i++) { state.player.position = { ...state.player.position, z: state.player.position.z + 0.4 }; await clock.tick() }
  assert.deepEqual(said().map(line => line.replace(/,.*/, '')), ['2: continue z5 2', '5: continue z6 2', '7: continue z7 2'])
  assert.equal(connection.names().filter(name => name === 'player_action').length, 3)
})

test('a press with nothing before the player swings: a flag says it from 1.20.10, and before a sound', async () => {
  for (const [version, sound, flag] of [['1.26.51', [], true], ['1.20.80', [], true], ['1.19.10', ['AttackNoDamage'], false], ['1.16.201', [42], false]] as const) {
    const { connection, clock, client, put, swings } = looking({ version, serverBreaks: false })
    put(NEAR, 'air')
    put(FAR, 'air')
    client.step()
    connection.sent.length = 0
    client.input.attack(true)
    await clock.tick(3)
    const sent = connection.sent.flatMap(({ name, params }) => name === 'level_sound_event' ? [params] : []), input = connection.sent.flatMap(({ name, params }) => name === 'player_auth_input' ? [params.input_data] : [])
    assert.deepEqual([swings(), sent.map(({ sound_id: id }) => id)], [['attack'], sound], version)
    if (sound.length) assert.equal(sent[0]!.position.y.toFixed(3), '100.900')
    assert.deepEqual(input.map(data => data && Array.isArray(data) ? data.includes('missed_swing') : data !== undefined && 'missed_swing' in data && data.missed_swing === true), [flag, false, false], version)
  }
})
