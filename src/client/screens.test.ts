import assert from 'node:assert/strict'
import { test } from 'node:test'
import { settled } from './clock.ts'
import { root } from '../protocol/nbt.ts'
import { CURSOR, own } from '../state/inventory.ts'
import { columnAt } from '../state/world.ts'
import { EMPTY, entityOf, joined, playing, stack } from '../../test/support/fake.ts'

const BLOCK = { x: 1, y: 100, z: 2 }

test('a block opens at the first click when the server says so, and a chest when its contents have come', async () => {
  const { connection, client } = joined()
  const opening = client.openBlock(BLOCK, 'container')
  let open = false
  void opening.then(() => { open = true })
  await settled()
  connection.receive('container_open', { window_id: 3, window_type: 'container', coordinates: BLOCK, runtime_entity_id: -1n })
  await settled()
  assert.equal(open, false)
  connection.receive('inventory_content', { window_id: 3, input: [EMPTY, stack('diamond', 5, 20)] })
  assert.equal((await opening).window.type, 'container')
  assert.equal(client.inventory.at({ container: 'container', slot: 1 })?.name, 'diamond')
  assert.equal(connection.names().filter(n => n === 'inventory_transaction').length, 1)
})

test('a click that named the wrong block is repeated after limits.clickAgain ticks, with the right one', async () => {
  const { connection, client, clock } = joined()
  columnAt(client.state.world, 0, 0)
  const clicks = () => connection.sent.flatMap(p => p.name === 'inventory_transaction' ? [JSON.stringify(p.params, (_k, v: unknown) => typeof v === 'bigint' ? Number(v) : v)] : [])
  const opening = client.openBlock(BLOCK, 'container')
  await settled()
  connection.receive('update_block', { position: BLOCK, block_runtime_id: 1234 })
  await settled()
  await clock.tick(client.limits.clickAgain - 1)
  assert.equal(clicks().length, 1)
  await clock.tick()
  assert.equal(clicks().length, 2)
  assert.match(clicks()[1] ?? '', /"block_runtime_id":1234/)
  connection.receive('container_open', { window_id: 3, window_type: 'anvil', coordinates: BLOCK, runtime_entity_id: -1n })
  assert.equal((await opening).window.type, 'anvil')
})

test('a click is not made again when the screen has opened late, or the connection has ended', async () => {
  const { connection, client, clock } = joined()
  const opening = client.openBlock(BLOCK, 'container')
  await settled()
  await clock.tick(client.limits.click + 1)
  connection.receive('container_open', { window_id: 3, window_type: 'anvil', coordinates: BLOCK, runtime_entity_id: -1n })
  await clock.tick(client.limits.clickAgain)
  assert.equal((await opening).window.type, 'anvil')
  assert.equal(connection.names().filter(n => n === 'inventory_transaction').length, 1)
  const other = joined()
  const ended = assert.rejects(other.client.openBlock(BLOCK, 'container'), /closed/)
  await settled()
  other.connection.emit('close')
  await ended
})

test('a click on a block before 1.19 comes with a player_action, and is made again when nothing is answered', async () => {
  const { connection, client, clock } = joined('1.18.30')
  const opening = assert.rejects(client.openBlock(BLOCK, 'container'), /Waited 100 ticks for the block at 1 100 2 to open/)
  await settled()
  const click = ['animate', 'inventory_transaction', 'player_action']
  assert.deepEqual(connection.names(), click)
  await clock.tick(client.limits.click + client.limits.clickAgain)
  assert.deepEqual(connection.names(), [...click, ...click])
  await clock.tick(client.limits.answer)
  await opening
})

test('closing waits for the server, and opening closes what is open', async () => {
  const { connection, client } = joined()
  connection.receive('container_open', { window_id: 3, window_type: 'anvil', coordinates: BLOCK, runtime_entity_id: -1n })
  const opening = client.openInventory()
  await settled()
  assert.deepEqual(connection.names(), ['container_close'])
  connection.receive('container_close', { window_id: 3 })
  await settled()
  assert.deepEqual(connection.names(), ['container_close', 'interact'])
  connection.receive('container_open', { window_id: 1, window_type: 'inventory', coordinates: BLOCK, runtime_entity_id: 1n })
  assert.equal((await opening).window.type, 'inventory')
})

test('closing puts back what a workstation has, and drops nothing that has room', async () => {
  const { connection, client, at, sent } = playing('anvil', [[CURSOR, { name: 'stick', count: 3 }], [{ container: 'anvil_input', slot: 1 }, { name: 'diamond', count: 1 }]])
  await client.closeScreen()
  assert.deepEqual([at(own(0)), at(own(1)), at(CURSOR), client.state.screen.window], ['3 stick', '1 diamond', undefined, undefined])
  assert.deepEqual([sent(), connection.names().at(-1)], [[['place'], ['place']], 'container_close'])
})

test('closing stops when the server closes the screen first', async () => {
  const { connection, client } = playing('anvil', [[CURSOR, { name: 'stick', count: 3 }]])
  connection.accepts = false
  const closing = client.closeScreen()
  await settled()
  connection.receive('container_close', { window_id: 5 })
  connection.answer(-1, [['horse_equip', 99, 0, 0]])
  await closing
  assert.ok(!connection.names().includes('container_close'))
})

test('an entity: the player looks at it, points at it and clicks it', async () => {
  const { connection, client } = joined()
  connection.receive('add_entity', { runtime_id: 9n, unique_id: 90n, entity_type: 'minecraft:villager_v2', attributes: [], metadata: [], position: { x: 0.5, y: 101.62, z: 9 } })
  const opening = client.openEntity(9n, 'trading')
  await settled()
  assert.deepEqual(connection.names(), ['interact', 'inventory_transaction'])
  connection.receive('update_trade', { window_id: 6, window_type: 'trading', villager_unique_id: 90n, offers: root({}) })
  assert.equal((await opening).window.type, 'trading')
  assert.equal(client.state.player.rotation.yaw + 0, 0)
  client.internals.interaction.clickEntity(10n) // one that is not known is not looked at
  assert.deepEqual(connection.names().slice(2), ['interact', 'inventory_transaction'])
})

test('the container of a script is closed by the player, or when the server asks; it is gone when the server says so', () => {
  const { connection, client } = joined('1.26.70')
  const said = () => connection.sent.splice(0).flatMap(p => p.name === 'virtual_container_close' ? [[p.params.session_id, p.params.kind, p.params.cause]] : [])
  const hears = (kind: string, session = 1n) => { connection.receive('virtual_container_close', { session_id: session, kind, cause: 'unknown' }) }
  assert.throws(() => { client.internals.screens.closeVirtual() }, /No virtual container/)
  const open = () => { connection.receive('virtual_container_open', { container_id: 2, session_id: 1n, title: 'T', slots: [] }) }
  open()
  client.internals.screens.closeVirtual()
  assert.deepEqual([said(), client.state.screen.virtual?.title], [[[1n, 'closed', 'user_closed']], 'T'])
  hears('confirmed', 2n)
  assert.ok(client.state.screen.virtual, 'another session')
  hears('confirmed')
  assert.equal(client.state.screen.virtual, undefined)
  open()
  hears('request')
  client.step()
  assert.deepEqual(said(), [[1n, 'closed', 'server_requested']], 'once')
})

test('closeScreen closes the container of a script too, and waits until the server says that it is gone', async () => {
  const { connection, client } = joined('1.26.70')
  await client.closeScreen()
  connection.receive('virtual_container_open', { container_id: 2, session_id: 1n, title: 'T', slots: [] })
  const closed = client.closeScreen()
  await settled()
  assert.ok(connection.names().includes('virtual_container_close'))
  connection.receive('virtual_container_close', { session_id: 1n, kind: 'closed', cause: 'unknown' })
  await closed
  assert.equal(client.state.screen.virtual, undefined)
})

test('an entity that is not known is only clicked', async () => {
  const { connection, client, clock } = joined()
  const opening = assert.rejects(client.openEntity(77n, 'container', { ticks: 3 }), { code: 'timeout' })
  await settled()
  await clock.tick(4)
  await opening
  assert.deepEqual([client.state.input.held.sneak, connection.names().includes('inventory_transaction')], [false, true])
})

test('what can be ridden opens for who sneaks, or sits on it', async () => {
  for (const [held, rides] of [[false, false], [true, false], [false, true]] as const) {
    const { connection, client, clock } = joined(), { state } = client, id = 9n
    state.entities.set(id, entityOf('donkey', 9n, { position: { x: 2, y: 100, z: 0.5 } }))
    if (held) { state.input.held.sneak = true; state.player.flags.sneaking = true }
    if (rides) state.player.riding = { entityId: id } as never
    const opening = client.openEntity(id, 'horse')
    await settled()
    const clicked = () => connection.names().includes('inventory_transaction')
    assert.deepEqual([state.input.held.sneak, clicked()], [!rides, held])
    if (!held && !rides) {
      state.player.flags.sneaking = true
      await clock.tick()
      await settled()
      assert.equal(clicked(), true)
    }
    connection.receive('update_equipment', { window_id: 3, window_type: 'horse', entity_id: 9n, inventory: root({}) })
    connection.receive('inventory_content', { window_id: 3, input: [EMPTY] })
    assert.equal((await opening).window.type, 'horse')
    assert.equal(state.input.held.sneak, held)
    assert.equal(connection.sent.some(p => p.name === 'interact' && p.params.action_id === 'open_inventory'), rides)
  }
})
