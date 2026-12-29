import assert from 'node:assert/strict'
import { test } from 'node:test'
import { entityOf, joined } from '../../test/support/fake.ts'
import type { Item } from '../protocol/items.ts'
import { EYE_HEIGHT } from '../state/player.ts'
import type { ClientEvents } from './events.ts'

/** Writes down all events of some names. */
function listening (...names: Array<keyof ClientEvents>) {
  const { client, connection } = joined(), said: unknown[][] = []
  for (const name of names) client.events.on(name, event => said.push([name, event]))
  /** What a tick tells after a change. */
  const after = (change: () => void) => { change(); client.step(); return said.splice(0) }
  return { client, connection, state: client.state, after }
}

test('how the player is', () => {
  const { client, state: { player }, after } = listening('healthChange', 'experienceChange', 'airChange', 'die', 'respawn', 'spawn'), set = (name: string, value: number) => player.attributes.set(`minecraft:${name}`, value)
  assert.deepEqual(after(() => {}), [])
  assert.deepEqual(after(() => { set('health', 5); set('player.hunger', 7) }), [['healthChange', { health: 5, food: 7, saturation: undefined }]])
  assert.deepEqual(after(() => { set('player.level', 2) }), [['experienceChange', { level: 2, experience: undefined }]])
  assert.deepEqual(after(() => { player.metadata.set('air', 20) }), [['airChange', { air: 20 }]])
  assert.deepEqual(after(() => { player.dead = 'dead' }), [['die', { position: client.player.position }]])
  assert.deepEqual(after(() => { delete player.dead }), [['respawn', { position: client.player.position }]])
  assert.deepEqual([true, false].map(spawned => after(() => { client.spawned = spawned })), [[['spawn', { position: client.player.position }]], []])
})

test('entities that come and go', () => {
  const { state: { entities }, after } = listening('entitySpawn', 'entityDie', 'entityRemove', 'itemDrop', 'itemPickup')
  const cow = entityOf('cow', 20n), item = { name: 'stick', count: 1 } as Item, stick = entityOf('item', 30n, { item }), arrow = entityOf('arrow', 40n)
  assert.deepEqual(after(() => { entities.set(2n, cow) }), [['entitySpawn', { id: 2n, entity: cow }]])
  assert.deepEqual(after(() => { cow.dying = true }), [['entityDie', { id: 2n, entity: cow }]])
  assert.deepEqual(after(() => { entities.delete(2n) }), [['entityRemove', { id: 2n, entity: cow }]])
  assert.deepEqual(after(() => { entities.set(3n, stick).set(4n, arrow) }).slice(2), [['itemDrop', { id: 3n, item, position: stick.position }]])
  stick.takenBy = arrow.takenBy = 1n
  assert.deepEqual(after(() => { entities.clear() }).slice(2), [['itemPickup', { id: 3n, item, by: 1n }], ['itemPickup', { id: 4n, item: undefined, by: 1n }]])
})

test('players, screens, bars, weather and chat', () => {
  const { state, state: { listed, screen, bosses, environment, chat }, after } = listening('playerJoin', 'playerLeave', 'screenOpen', 'screenClose', 'bossBarChange', 'bossBarRemove', 'weatherChange', 'chat', 'titleChange')
  const one = { uniqueId: 20n, name: 'One', xuid: '1' }, bar = { title: 'Dragon', progress: 1, color: 'pink', overlay: 'progress' }, message = { type: 'chat', message: 'hi', needsTranslation: false }
  assert.deepEqual(after(() => { listed.set(20n, { name: 'One', xuid: '1' }) }), [['playerJoin', { player: one }]])
  assert.deepEqual(after(() => { listed.delete(20n) }), [['playerLeave', { player: one }]])
  const window = { id: 1, type: 'container' as const, data: {}, filled: false }
  assert.deepEqual(after(() => { screen.window = window }), [['screenOpen', { window }]])
  assert.deepEqual(after(() => { screen.window = undefined }), [['screenClose', { window }]])
  assert.deepEqual(after(() => { bosses.set(5n, bar) }), [['bossBarChange', { id: 5n, bar }]])
  assert.deepEqual(after(() => { bosses.set(5n, { ...bar, progress: 0.5 }) }), [['bossBarChange', { id: 5n, bar: { ...bar, progress: 0.5 } }]])
  assert.deepEqual(after(() => { bosses.delete(5n) }), [['bossBarRemove', { id: 5n, bar: { ...bar, progress: 0.5 } }]])
  assert.deepEqual(after(() => { environment.rain = 1 }), [['weatherChange', { isRaining: true, isThundering: false }]])
  assert.deepEqual(after(() => { chat.messages.push(message) }), [['chat', message]])
  assert.deepEqual(after(() => { state.chat.title.title = 'Hello' }), [['titleChange', { title: 'Hello', fadeIn: 0, stay: 0, fadeOut: 0 }]])
})

test('sounds, particles and blocks, which are only in packets', () => {
  const { client, connection, after } = listening('soundPlay', 'particleSpawn'), position = { x: 1, y: 2, z: 3 }
  const receives = (name: Parameters<typeof connection.receive>[0], params: object) => after(() => { connection.receive(name, params) })
  assert.deepEqual(receives('play_sound', { name: 'random.orb', coordinates: { x: 4, y: -480, z: 12 }, volume: 1, pitch: 1.5 }), [['soundPlay', { name: 'random.orb', position: { x: 0.5, y: -60, z: 1.5 }, volume: 1, pitch: 1.5 }]])
  assert.deepEqual(receives('level_sound_event', { sound_id: 'Hit', position, entity_type: 'minecraft:cow' }), [['soundPlay', { name: 'Hit', position, entityType: 'cow' }]])
  assert.deepEqual(receives('spawn_particle_effect', { particle_name: 'heart', position }), [['particleSpawn', { name: 'heart', position }]])
  // nobody listens
  connection.receive('update_block', { position, block_runtime_id: 1, layer: 0 })
  const blocks: unknown[] = []
  client.events.on('blockChange', ({ position: { x }, block }) => blocks.push([x, block?.name]))
  connection.receive('update_block', { position, block_runtime_id: 1, layer: 0 })
  connection.receive('update_block', { block_runtime_id: 1, layer: 0 })
  connection.receive('update_block_synced', { coordinates: { ...position, x: 2 }, block_runtime_id: 1, data_layer_id: 0, entity_unique_id: 5n, transition_type: 'create' })
  connection.receive('update_subchunk_blocks', { blocks: [{ position: { ...position, x: 3 }, runtime_id: 1 }], extra: [{ position: { ...position, x: 4 }, runtime_id: 1 }] })
  assert.deepEqual(blocks, [1, 2, 3, 4].map(x => [x, undefined]))
})

test('columns come in parts, and go', () => {
  const { state: { world }, after } = listening('columnLoad', 'columnRemove')
  const load = (key: string) => () => { world.loaded.set(key, ++world.loads) }
  assert.deepEqual(after(load('1 -2')), [['columnLoad', { x: 1, z: -2 }]])
  assert.deepEqual(after(() => {}), [])
  assert.deepEqual(after(load('1 -2')), [['columnLoad', { x: 1, z: -2 }]])
  // another dimension has a column at the same place
  assert.deepEqual(after(() => { world.loaded.clear(); load('1 -2')() }), [['columnLoad', { x: 1, z: -2 }]])
  assert.deepEqual(after(() => { world.loaded.clear() }), [['columnRemove', { x: 1, z: -2 }]])
})

test('the server corrects where the player is, not what it rides', () => {
  const { connection, after } = listening('moveCorrection'), correction = { position: { x: 1, y: 10 + EYE_HEIGHT, z: 2 }, delta: { x: 0, y: 0, z: 0 }, on_ground: true, tick: 1n }
  const corrects = (prediction_type: string) => after(() => { connection.receive('correct_player_move_prediction', { ...correction, prediction_type }) })
  assert.deepEqual([corrects('player'), corrects('vehicle')], [[['moveCorrection', { position: { x: 1, y: 10, z: 2 } }]], []])
})

test('a listener stops, fails or waits', async () => {
  const { client, client: { events, state: { player } } } = joined(), said: number[] = [], health = (value: number) => { player.attributes.set('minecraft:health', value); client.step() }
  const stops = [1, 2].map(i => events.on('healthChange', () => said.push(i)))
  health(1)
  stops[0]!()
  health(2)
  stops[1]!()
  health(3)
  // an old one does not stop those that came later
  const fails = events.on('healthChange', () => { throw new Error('No') })
  stops[1]!()
  health(4)
  fails()
  assert.deepEqual([said, client.problems.map(({ message }) => message)], [[1, 2, 2], ['No']])
  const next = events.next('healthChange'), low = events.next('healthChange', ({ health: value }) => value! < 5)
  health(9)
  health(2)
  assert.deepEqual([(await next).health, (await low).health], [9, 2])
  const never = events.next('die', undefined, { ticks: 1 })
  client.step()
  client.step()
  await assert.rejects(never, /the event die/)
})

test('the end comes last', () => {
  const { client, after } = listening('healthChange', 'disconnect')
  const said = after(() => { client.state.player.attributes.set('minecraft:health', 1); client.disconnect() })
  assert.equal(client.closed?.code, 'disconnected')
  assert.deepEqual([said.map(([name]) => name), said[1]?.[1]], [['healthChange', 'disconnect'], { error: client.closed }])
})
