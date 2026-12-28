import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client } from '../client.ts'
import { ManualClock } from '../clock.ts'
import { entityOf } from '../../../test/support/fake.ts'
import { FakeConnection } from '../../../test/support/fake-connection.ts'
import type { Vec3 } from '../../protocol/packets.ts'
import { columnAt } from '../../state/world.ts'

const NEAR = { x: 0, y: 101, z: 2 }, FAR = { x: 0, y: 101, z: 3 }

/** The player looks at two blocks of stone, one behind the other. */
function looking ({ version = '1.21.42', serverBreaks = true, mode = 'survival', time }: { version?: string, serverBreaks?: boolean, mode?: string, time?: () => number } = {}) {
  const connection = new FakeConnection(), clock = new ManualClock(), client = new Client(connection, version, { clock, time }), { state } = client
  connection.receive('start_game', { entity_id: 1n, runtime_entity_id: 1n, player_gamemode: mode, itemstates: [], dimension: 'overworld', player_position: { x: 0.5, y: 101.62, z: 0.5 }, server_authoritative_block_breaking: serverBreaks })
  connection.emit('spawn')
  client.step()
  columnAt(state.world, 0, 0)
  const put = (position: Vec3, name: string) => { connection.receive('update_block', { position, coordinates: position, block_runtime_id: state.globals.registry.blocksByName[name]!.defaultState!, layer: 0 }) }
  const breaks = (position: Vec3, ticks: number) => { connection.receive('level_event', { event: 'block_start_break', position, data: Math.floor(65535 / ticks) }) }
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
  return { connection, clock, client, put, breaks, said, swings }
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
  const { clock, client, put, breaks, said, swings } = looking()
  client.input.attack(true)
  await clock.tick()
  breaks(NEAR, 3)
  await clock.tick(3)
  put(NEAR, 'air')
  await clock.tick(5)
  breaks(FAR, 20)
  await clock.tick(4)
  client.input.attack(false)
  await clock.tick(2)
  assert.deepEqual(said(), ['0: start z2 2', '2: continue z2 2, predict z2 2', '7: continue z3 2', '13: abort z3 24'])
  assert.deepEqual(new Set(swings()), new Set(['mine']))
})

test('the next block is begun 250 ms after the last one, however long the ticks are', async () => {
  let now = 0
  const { clock, client, put, breaks, said } = looking({ time: () => now })
  const ticks = async (count: number, length: number) => { for (let i = 0; i < count; i++) { now += length; await clock.tick() } }
  client.input.attack(true)
  await ticks(1, 10)
  breaks(NEAR, 3)
  await ticks(2, 10)
  put(NEAR, 'air')
  await ticks(26, 10)
  assert.deepEqual(said(), ['0: start z2 2', '2: continue z2 2, predict z2 2', '27: continue z3 2'])
})

test('after a block that takes one tick the next one is begun at once', async () => {
  const { clock, client, put, breaks, said } = looking()
  client.input.attack(true)
  await clock.tick()
  breaks(NEAR, 1)
  await clock.tick()
  put(NEAR, 'air')
  await clock.tick(2)
  assert.deepEqual(said(), ['0: start z2 2', '1: continue z2 2, predict z2 2', '2: continue z3 2'])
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
  const { clock, client, breaks, said } = looking({ version: '1.20.80', serverBreaks: false })
  client.input.attack(true)
  await clock.tick()
  breaks(NEAR, 3)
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
    const { connection, clock, client, put, breaks } = looking({ version, serverBreaks: false })
    client.input.attack(true)
    await clock.tick()
    breaks(NEAR, 3)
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
