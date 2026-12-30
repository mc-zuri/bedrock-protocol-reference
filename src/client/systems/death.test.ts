import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joined } from '../../../test/support/fake.ts'

function killed (version: string, rules: Array<{ name: string, value: boolean }> = [], options: Parameters<typeof joined>[1] = {}) {
  const { connection, clock, client } = joined(version, options)
  connection.emit('spawn')
  client.step()
  client.state.player.entityId = 1n
  connection.receive('game_rules_changed', { rules })
  connection.sent.length = 0
  connection.receive('entity_event', { runtime_entity_id: 1n, event_id: 'death_animation', data: 0 })
  const said = () => connection.sent.splice(0).map(({ name, params }) => name === 'player_action' ? `${String(params.action)} ${params.face}` : name)
  const place = () => { connection.receive('respawn', { position: { x: 1, y: 2, z: 3 }, state: 1, runtime_entity_id: 0n }) }
  return { connection, clock, client, said, place }
}

test('who is dead sends no input until the server has a place for it', async () => {
  const { clock, client, said, place } = killed('1.21.93'), { tick } = client.state.player
  await clock.tick(3)
  assert.deepEqual([said(), client.state.player.tick - tick > 2n], [[], true])
  client.player.respawn()
  assert.throws(() => { client.player.respawn() }, /not dead/)
  place()
  await clock.tick()
  assert.deepEqual([said().filter(name => name !== 'interact' && name !== 'mob_equipment'), client.state.player.dead], [['respawn', 'respawn -1', 'player_auth_input', 'client_camera_aim_assist'], undefined])
})

test('with the game rule for it, the client asks by itself, once', async () => {
  const { clock, said, place } = killed('1.18.30', [{ name: 'doImmediateRespawn', value: true }])
  await clock.tick(3)
  assert.deepEqual(said(), ['respawn'])
  place()
  await clock.tick()
  assert.deepEqual(said()[0], 'respawn -1')
})

test('who has died in another dimension: before 1.19.50 it does not wait for the blocks', async () => {
  for (const [version, stands] of [['1.18.30', false], ['1.20.80', true]] as const) {
    const { connection, clock, client, said, place } = killed(version)
    client.player.respawn()
    connection.receive('change_dimension', { dimension: 0, position: { x: 4, y: 12, z: 4 }, respawn: false })
    place()
    assert.equal(client.state.player.travel !== undefined, stands, version)
    await clock.tick()
    assert.ok(said().includes('respawn -1'))
  }
})

test('who has died in another dimension stands up in the world that it has loaded before', async () => {
  const { connection, clock, client, said, place } = killed('1.21.93', [], { loading: { world: () => true } })
  client.player.respawn()
  connection.receive('change_dimension', { dimension: 0, position: { x: 4, y: 12, z: 4 }, respawn: false })
  await clock.tick(3)
  assert.deepEqual([said(), client.state.player.travel?.stage], [['respawn', 'dimension_change_ack 0'], 'acknowledged'])
  place()
  await clock.tick()
  assert.deepEqual([said().slice(0, 2), client.state.player.travel], [['respawn -1', 'client_camera_aim_assist'], undefined])
})

test('who leaves the credits after the End is brought home as after a death, and sends inputs all the time', async () => {
  const { connection, clock, client } = joined('1.26.70')
  connection.emit('spawn')
  await clock.tick()
  const said = () => connection.sent.splice(0).flatMap(({ name, params }) => name === 'player_action' ? [String(params.action)] : name === 'show_credits' ? [`credits ${params.status}`] : [])
  const credits = (status: number) => { connection.receive('show_credits', { runtime_entity_id: 1n, status }) }
  credits(1)
  assert.throws(() => { client.player.leaveCredits() }, /No credits/)
  assert.equal(client.player.seesCredits, false)
  credits(0)
  assert.equal(client.player.seesCredits, true)
  client.player.leaveCredits()
  assert.equal(client.player.seesCredits, false)
  assert.throws(() => { client.player.leaveCredits() }, /No credits/)
  connection.receive('respawn', { position: { x: 1, y: 2, z: 3 }, state: 1, runtime_entity_id: 0n })
  await clock.tick(2)
  assert.deepEqual([said(), client.state.player.credits], [['credits 1', 'respawn'], undefined])
})

test('until 1.20.15 the client says itself that the body disappears after 20 ticks, unless the server does first, and that it is back', async () => {
  const sounds = async (version: string, serverSays = false) => {
    const { connection, clock, client, place } = killed(version), said: string[] = []
    const listen = () => { for (const { name, params } of connection.sent.splice(0)) if (name === 'level_sound_event') said.push(`${String(params.sound_id)} ${params.position.y.toFixed(2)}`) }
    client.state.player.position = { x: 1, y: 11.62, z: 3 }
    await clock.tick(18)
    listen()
    assert.deepEqual(said, [])
    if (serverSays) connection.receive('level_sound_event', { sound_id: 'Disappeared', position: { x: 1, y: 10.1, z: 3 }, extra_data: -1, entity_type: 'minecraft:player', is_baby_mob: false, is_global: false })
    await clock.tick(4)
    client.player.respawn()
    place()
    await clock.tick()
    listen()
    return said
  }
  assert.deepEqual([await sounds('1.19.80'), await sounds('1.19.80', true)], [['Disappeared 10.10', 'Reappeared 0.48'], ['Reappeared 0.48']])
  assert.deepEqual([await sounds('1.18.30'), await sounds('1.20.30')], [[], []])
  const { clock, client, said, place } = killed('1.19.80')
  client.player.respawn()
  place()
  await clock.tick()
  const names = said()
  assert.deepEqual([names.includes('respawn -1'), names.includes('level_sound_event')], [true, false], 'back before it has disappeared')
})
