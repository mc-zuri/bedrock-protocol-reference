import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joined } from '../../../test/support/fake.ts'
import type { ClientOptions } from '../client.ts'
import { BedrockPhysicsEngine } from '../../physics/bedrock.ts'
import { columnAt } from '../../state/world.ts'

/** The server sends the player to the Nether. */
function sent (version: string, more: object = {}, options: ClientOptions = {}) {
  const { connection, clock, client } = joined(version, options)
  connection.emit('spawn')
  client.step()
  connection.sent.length = 0
  connection.receive('change_dimension', { dimension: 1, position: { x: 4, y: 12, z: 4 }, respawn: false, ...more })
  const said = () => connection.sent.flatMap(({ name, params }) => name === 'player_action' ? [String(params.action)] : name === 'serverbound_loading_screen' ? [`${params.type} ${params.loading_screen_id}`] : [])
  const arrive = () => { connection.receive('player_action', { runtime_entity_id: 1n, action: 'dimension_change_ack', position: { x: 0, y: 0, z: 0 }, result_position: { x: 0, y: 0, z: 0 }, face: 0 }) }
  return { connection, clock, client, said, arrive }
}

test('a loading screen until the server has said that it is done and the column is there', async () => {
  const { clock, client, said, arrive } = sent('1.21.42', { loading_screen_id: 3 })
  await clock.tick(2)
  arrive()
  await clock.tick(2)
  assert.deepEqual(said(), ['1 3'])
  columnAt(client.state.world, 0, 0)
  await clock.tick(3)
  assert.deepEqual([said(), client.state.player.travel], [['1 3', 'dimension_change_ack', '2 3'], undefined])
})

test('from 1.21.70 the aim assist is cleared with it', async () => {
  const { connection, clock } = sent('1.26.60', { loading_screen_id: 0 }, { loading: { world: () => loaded } }), cleared = () => connection.names().filter(name => name === 'client_camera_aim_assist').length
  let loaded = false
  await clock.tick(2)
  assert.equal(cleared(), 0)
  connection.receive('move_player', { runtime_id: 1, position: { x: 4, y: 20, z: 4 }, pitch: 0, yaw: 0, head_yaw: 0, mode: 'reset', on_ground: true, ridden_runtime_id: 0, tick: 1n })
  await clock.tick(2)
  assert.equal(cleared(), 1)
  loaded = true
  await clock.tick(3)
  assert.equal(cleared(), 2)
})

test('without a screen before 1.21.20', async () => {
  const { clock, client, said, arrive } = sent('1.20.80')
  columnAt(client.state.world, 0, 0)
  arrive()
  await clock.tick(3)
  assert.deepEqual([said(), client.state.player.travel], [['dimension_change_ack'], undefined])
})

test('before 1.19.50 the client says it at once, and the player stands until the blocks are there', async () => {
  const { clock, client, said } = sent('1.18.30')
  await clock.tick(5)
  assert.deepEqual([said(), client.state.player.travel?.stage], [['dimension_change_ack'], 'acknowledged'])
  client.state.world.air.set('0 0', new Set([0]))
  await clock.tick(2)
  assert.ok(client.state.player.travel)
  await clock.tick()
  assert.equal(client.state.player.travel, undefined)
})

test('from 1.19.0 the player moves a tick after the blocks are there', async () => {
  const { clock, client } = sent('1.19.1')
  await clock.tick(2)
  client.state.world.air.set('0 0', new Set([0]))
  await clock.tick()
  assert.ok(client.state.player.travel)
  await clock.tick()
  assert.equal(client.state.player.travel, undefined)
})

test('before 1.19.50 the player does not wait for the blocks of the Overworld', async () => {
  const stands = async (version: string) => {
    const { clock, client } = sent(version, { dimension: 0 })
    await clock.tick()
    return client.state.player.travel !== undefined
  }
  assert.deepEqual([await stands('1.17.10'), await stands('1.18.30'), await stands('1.19.40'), await stands('1.19.50')], [true, false, false, true])
})

test('before 1.19.50 who is put where the blocks are already moves at once, and who is put elsewhere waits for those', async () => {
  const { connection, clock, client } = sent('1.19.40'), { world, player } = client.state
  const put = (x: number) => { connection.receive('move_player', { runtime_id: 1, position: { x, y: 13.62, z: 4 }, pitch: 0, yaw: 0, head_yaw: 0, mode: 'reset', on_ground: true, ridden_runtime_id: 0, tick: 0n }) }
  world.air.set('0 0', new Set([0]))
  await clock.tick()
  put(20)
  await clock.tick(3)
  assert.ok(player.travel)
  world.air.set('1 0', new Set([0]))
  columnAt(world, 1, -1)
  player.position = { ...player.position, z: 0 }
  await clock.tick()
  assert.deepEqual([...world.unread], [['1 -1', new Set([0])]], 'what comes now is too late for the first move')
  await clock.tick()
  assert.equal(player.travel, undefined)
  await clock.tick()
  assert.equal(world.unread.size, 0)

  player.position = { x: 4, y: 13.62, z: 4 }
  player.travel = { arrived: false, stage: 'new', placed: true }
  await clock.tick()
  assert.equal(player.travel, undefined)
})

test('before 1.18.0 the client says nothing until the blocks are there, and then the player moves at once from its new place', async () => {
  const physics = new BedrockPhysicsEngine()
  const { connection, clock, client, said } = sent('1.17.10', {}, { physics }), inputs = () => connection.sent.flatMap(({ name, params }) => name === 'player_auth_input' ? [params] : [])
  const { tick } = client.state.player
  await clock.tick(5)
  assert.deepEqual([said(), inputs().length, client.state.player.tick - tick], [['dimension_change_ack'], 0, 5n])
  client.state.world.air.set('0 0', new Set([0]))
  await clock.tick()
  const [{ position, delta } = assert.fail()] = inputs()
  assert.deepEqual([position.x, position.z, delta.y < 0], [4, 4, true])
})

test('the one who has the client can say when it is loaded', async () => {
  let screen = false
  const { clock, said } = sent('1.21.42', { loading_screen_id: 0 }, { loading: { world: () => true, screen: () => screen } })
  await clock.tick(3)
  assert.deepEqual(said(), ['1 0', 'dimension_change_ack'])
  screen = true
  await clock.tick()
  assert.deepEqual(said(), ['1 0', 'dimension_change_ack', '2 0'])
})

test('from 1.26.60 who has no screen stands for a tick more', async () => {
  const stands = async (version: string) => {
    const { clock, client, arrive } = sent(version)
    columnAt(client.state.world, 0, 0)
    arrive()
    const first = client.state.player.travel !== undefined
    await clock.tick()
    return [first, client.state.player.travel !== undefined]
  }
  assert.deepEqual([await stands('1.26.40'), await stands('1.26.60')], [[false, false], [true, false]])
})
