import assert from 'node:assert/strict'
import { test } from 'node:test'
import { columnAt, setBlock } from '../../src/state/index.ts'
import { entityOf, joined } from '../../test/support/fake.ts'
import { Feed, type Tell } from '../server/feed.ts'

function feeding () {
  const { client, connection } = joined(), said: Array<[string, ...unknown[]]> = []
  const feed = new Feed(client, ((name, ...args) => { said.push([name, ...args]) }) as Tell)
  /** What is told of a name after a change, in one tick. */
  const after = (name: string, change: () => void = () => {}) => {
    change()
    client.step()
    return said.splice(0).filter(([one]) => one === name).map(([, ...args]) => args)
  }
  return { client, connection, feed, said, after }
}

test('a page gets the world, and the columns with what has changed in them', () => {
  const { client, connection, feed, said, after } = feeding(), { world } = client.state, stone = world.registry.blocksByName['stone']!.defaultState!
  assert.deepEqual(said[0], ['world', { version: client.version, hashes: false, dimension: 0 }])
  after('column')
  const column = () => {
    columnAt(world, 1, 0)
    setBlock(world, { x: 17, y: 3, z: 2 }, stone)
    world.loaded.set('1 0', ++world.loads)
  }
  // it is told after the tick, and goes in the next one
  assert.deepEqual(after('column', column), [])
  const [[sent]] = after('column') as [[{ x: number, z: number, blocks: string }]]
  assert.deepEqual([sent.x, sent.z, world.Column && (JSON.parse(sent.blocks) as { x: number }).x], [1, 0, 1])
  assert.deepEqual(after('column'), [])
  assert.deepEqual(after('block', () => { connection.receive('update_block', { position: { x: 17, y: 3, z: 2 }, block_runtime_id: stone + 1, layer: 0 }) })[0]?.[1], [stone + 1, world.registry.blocksByName['air']!.defaultState])
  assert.deepEqual(after('columnGone', () => { world.loaded.delete('1 0'); world.columns.delete('1 0') }), [[{ x: 1, z: 0 }]])
  feed.all()
  assert.equal(after('world').length, 1)
})

test('the shapes that stop the camera come once, and again when a block has changed', () => {
  const { client, connection, after } = feeding(), { world } = client.state, stone = world.registry.blocksByName['stone']!.defaultState!
  client.state.player.position = { x: 8, y: 9.62, z: 8 }
  columnAt(world, 0, 0)
  setBlock(world, { x: 1, y: 2, z: 3 }, stone)
  for (let i = 0; i < 20; i++) after('shapes')
  assert.deepEqual(after('shapes'), [])
  const [[section]] = after('shapes', () => { connection.receive('update_block', { position: { x: 2, y: 2, z: 3 }, block_runtime_id: stone, layer: 0 }) }) as [[{ x: number, y: number, z: number, cells: ArrayBuffer }]]
  const cells = new Uint16Array(section.cells)
  assert.deepEqual([section.x, section.y, section.z, cells[1 | 3 << 4 | 2 << 8], cells[2 | 3 << 4 | 2 << 8], cells[3 | 3 << 4 | 2 << 8]], [0, 0, 0, 1, 1, 0])
})

test('the page turns the player, until something else does', () => {
  const { client, feed, after } = feeding()
  after('turned')
  assert.deepEqual(after('turned', () => { feed.turned({ yaw: 90, pitch: 10, turn: 0 }) }), [])
  assert.deepEqual(client.state.player.rotation, { yaw: 90, pitch: 10 })
  assert.deepEqual(after('turned', () => { client.input.look(0, 45) }), [[{ yaw: 45, pitch: 0, turn: 1 }]])
  // it was on its way before the page knew
  feed.turned({ yaw: 91, pitch: 10, turn: 0 })
  assert.equal(client.state.player.rotation.yaw, 45)
})

test('entities are told when they change, and when they go', () => {
  const { client: { state: { entities } }, after, feed } = feeding(), cow = entityOf('cow', 20n)
  after('entities')
  const views = (change?: () => void) => after('entities', change).map(([changed, gone]) => [(changed as Array<{ id: string }>).map(({ id }) => id), gone])
  assert.deepEqual(views(() => { entities.set(2n, cow) }), [[['2'], []]])
  assert.deepEqual(views(), [])
  assert.deepEqual(views(() => { cow.position = { x: 5, y: 5, z: 5 } }), [[['2'], []]])
  assert.deepEqual(views(() => { entities.clear() }), [[[], ['2']]])
  feed.stop()
  assert.deepEqual(after('pose'), [])
})

test('corrections and problems are counted', () => {
  const { client, connection, after } = feeding()
  after('health')
  assert.deepEqual(after('health', () => { connection.receive('correct_player_move_prediction', { prediction_type: 'player', position: { x: 0, y: 5, z: 0 }, delta: { x: 0, y: 0, z: 0 }, on_ground: true, tick: 1n }) }), [[{ corrections: 1, problems: [] }]])
  assert.deepEqual(after('health', () => { client.problems.push(new Error('No')) }), [[{ corrections: 1, problems: ['No'] }]])
})
