import assert from 'node:assert/strict'
import { test } from 'node:test'
import { entityOf, joined } from '../../test/support/fake.ts'
import type { Item } from '../protocol/items.ts'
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
  const { client, state: { player }, after } = listening('health', 'experience', 'air', 'death', 'respawn', 'spawn'), set = (name: string, value: number) => player.attributes.set(`minecraft:${name}`, value)
  assert.deepEqual(after(() => {}), [])
  assert.deepEqual(after(() => { set('health', 5); set('player.hunger', 7) }), [['health', { health: 5, food: 7, saturation: undefined }]])
  assert.deepEqual(after(() => { set('player.level', 2) }), [['experience', { level: 2, experience: undefined }]])
  assert.deepEqual(after(() => { player.metadata.set('air', 20) }), [['air', 20]])
  assert.deepEqual(after(() => { player.dead = 'dead' }), [['death', undefined]])
  assert.deepEqual(after(() => { delete player.dead }), [['respawn', undefined]])
  assert.deepEqual([true, false].map(spawned => after(() => { client.spawned = spawned })), [[['spawn', undefined]], []])
})

test('entities that come and go', () => {
  const { state: { entities }, after } = listening('entitySpawn', 'entityDead', 'entityGone', 'itemDrop', 'itemPickup')
  const cow = entityOf('cow', 20n), item = { name: 'stick', count: 1 } as Item, stick = entityOf('item', 30n, { item }), arrow = entityOf('arrow', 40n)
  assert.deepEqual(after(() => { entities.set(2n, cow) }), [['entitySpawn', { id: 2n, entity: cow }]])
  assert.deepEqual(after(() => { cow.dying = true }), [['entityDead', { id: 2n, entity: cow }]])
  assert.deepEqual(after(() => { entities.delete(2n) }), [['entityGone', { id: 2n, entity: cow }]])
  assert.deepEqual(after(() => { entities.set(3n, stick).set(4n, arrow) }).slice(2), [['itemDrop', { id: 3n, item, position: stick.position }]])
  stick.takenBy = arrow.takenBy = 1n
  assert.deepEqual(after(() => { entities.clear() }).slice(2), [['itemPickup', { id: 3n, item, by: 1n }], ['itemPickup', { id: 4n, item: undefined, by: 1n }]])
})

test('players, screens, bars, weather and chat', () => {
  const { state, state: { listed, screen, bosses, environment, chat }, after } = listening('playerJoined', 'playerLeft', 'windowOpen', 'windowClose', 'bossBar', 'bossBarGone', 'weather', 'chat', 'title')
  const one = { uniqueId: 20n, name: 'One', xuid: '1' }, bar = { title: 'Dragon', progress: 1, color: 'pink', overlay: 'progress' }, message = { type: 'chat', message: 'hi', needsTranslation: false }
  assert.deepEqual(after(() => { listed.set(20n, { name: 'One', xuid: '1' }) }), [['playerJoined', one]])
  assert.deepEqual(after(() => { listed.delete(20n) }), [['playerLeft', one]])
  const window = { id: 1, type: 'container' as const, data: {}, filled: false }
  assert.deepEqual(after(() => { screen.window = window }), [['windowOpen', window]])
  assert.deepEqual(after(() => { screen.window = undefined }), [['windowClose', window]])
  assert.deepEqual(after(() => { bosses.set(5n, bar) }), [['bossBar', { id: 5n, bar }]])
  assert.deepEqual(after(() => { bosses.set(5n, { ...bar, progress: 0.5 }) }), [['bossBar', { id: 5n, bar: { ...bar, progress: 0.5 } }]])
  assert.deepEqual(after(() => { bosses.delete(5n) }), [['bossBarGone', { id: 5n }]])
  assert.deepEqual(after(() => { environment.rain = 1 }), [['weather', { raining: true, thundering: false }]])
  assert.deepEqual(after(() => { chat.messages.push(message) }), [['chat', message]])
  assert.deepEqual(after(() => { state.chat.title.title = 'Hello' }), [['title', { title: 'Hello', fadeIn: 0, stay: 0, fadeOut: 0 }]])
})

test('sounds, particles and blocks, which are only in packets', () => {
  const { client, connection, after } = listening('sound', 'particle'), position = { x: 1, y: 2, z: 3 }
  const receives = (name: Parameters<typeof connection.receive>[0], params: object) => after(() => { connection.receive(name, params) })
  assert.deepEqual(receives('play_sound', { name: 'random.orb', coordinates: { x: 4, y: -480, z: 12 }, volume: 1, pitch: 1.5 }), [['sound', { name: 'random.orb', position: { x: 0.5, y: -60, z: 1.5 }, volume: 1, pitch: 1.5 }]])
  assert.deepEqual(receives('level_sound_event', { sound_id: 'Hit', position, entity_type: 'minecraft:cow' }), [['sound', { name: 'Hit', position, entityType: 'minecraft:cow' }]])
  assert.deepEqual(receives('spawn_particle_effect', { particle_name: 'heart', position }), [['particle', { name: 'heart', position }]])
  // nobody listens
  connection.receive('update_block', { position, block_runtime_id: 1, layer: 0 })
  const blocks: unknown[] = []
  client.events.on('blockChange', ({ position: { x }, block }) => blocks.push([x, block]))
  connection.receive('update_block', { position, block_runtime_id: 1, layer: 0 })
  connection.receive('update_block', { block_runtime_id: 1, layer: 0 })
  connection.receive('update_block_synced', { coordinates: { ...position, x: 2 }, block_runtime_id: 1, data_layer_id: 0, entity_unique_id: 5n, transition_type: 'create' })
  connection.receive('update_subchunk_blocks', { blocks: [{ position: { ...position, x: 3 }, runtime_id: 1 }], extra: [{ position: { ...position, x: 4 }, runtime_id: 1 }] })
  assert.deepEqual(blocks, [1, 2, 3, 4].map(x => [x, undefined]))
})

test('a listener stops, fails or waits', async () => {
  const { client, client: { events, state: { player } } } = joined(), said: number[] = [], health = (value: number) => { player.attributes.set('minecraft:health', value); client.step() }
  const stops = [1, 2].map(i => events.on('health', () => said.push(i)))
  health(1)
  stops[0]!()
  health(2)
  stops[1]!()
  health(3)
  // an old one does not stop those that came later
  const fails = events.on('health', () => { throw new Error('No') })
  stops[1]!()
  health(4)
  fails()
  assert.deepEqual([said, client.problems.map(({ message }) => message)], [[1, 2, 2], ['No']])
  const next = events.next('health'), low = events.next('health', ({ health: value }) => value! < 5)
  health(9)
  health(2)
  assert.deepEqual([(await next).health, (await low).health], [9, 2])
  const never = events.next('death', undefined, { ticks: 1 })
  client.step()
  client.step()
  await assert.rejects(never, /the event death/)
})

test('the end comes last', () => {
  const { client, after } = listening('health', 'end')
  const said = after(() => { client.state.player.attributes.set('minecraft:health', 1); client.disconnect() })
  assert.deepEqual([said.map(([name]) => name), String(said[1]?.[1])], [['health', 'end'], 'ActionError: The client has left'])
})
