import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SwingSource } from '../protocol/codecs/animate.ts'
import { BlockFace } from '../protocol/enums.ts'
import { compounds, root, short } from '../protocol/nbt.ts'
import type { NBT } from '../protocol/packets.ts'
import { OFFHAND, own, slotKey } from '../state/inventory.ts'
import { columnAt, setBlock } from '../state/world.ts'
import { entityOf, joined } from '../../test/support/fake.ts'

test('the item in the hand: another one is taken, and used', () => {
  const { connection, client } = joined()
  client.interaction.select(4)
  client.interaction.useItem()
  assert.deepEqual([client.state.player.selected, connection.names()], [4, ['interact', 'mob_equipment', 'inventory_transaction']])
})

test('the server hears of the hand only when it is another item', async () => {
  const { connection, clock, client } = joined(), told = () => connection.names().filter(name => name === 'mob_equipment').length
  connection.emit('spawn')
  await clock.tick(3)
  assert.equal(told(), 1)
  client.interaction.select(0)
  assert.equal(told(), 1)
  client.interaction.select(3)
  await clock.tick()
  assert.equal(told(), 2)
  client.state.inventory.apply([['inventory 3', { name: 'diamond', count: 1, metadata: 0, stackId: 9 }]])
  await clock.tick(2)
  assert.equal(told(), 3)
})

test('a stack that grows is the same item: the client does not look away for it', async () => {
  const { connection, clock, client } = joined()
  connection.emit('spawn')
  await clock.tick()
  connection.sent.length = 0
  client.state.inventory.apply([['inventory 0', { name: 'stick', count: 11, metadata: 0, stackId: 7 }]])
  await clock.tick()
  assert.deepEqual(connection.names(), ['mob_equipment', 'player_auth_input'])
})

test('what a click does to the hand is said when the server has answered, and until 1.19.0 an input later', async () => {
  for (const [version, later] of [['1.21.42', 0], ['1.18.30', 1]] as const) {
    const { connection, clock, client } = joined(version), told = () => connection.names().includes('mob_equipment')
    connection.emit('spawn')
    await clock.tick(2)
    connection.sent.length = 0
    client.pointer.click(own(0))
    await clock.tick(2)
    assert.equal(told(), false)
    connection.receive('item_stack_response', { responses: [{ status: 'ok', request_id: -1, containers: [{ slot_type: { container_id: 'cursor' }, container_id: 'cursor', slots: [{ slot: 0, count: 10, item_stack_id: 7, custom_name: '', durability_correction: 0 }] }] }] })
    assert.equal(told(), later === 0, version)
    await clock.tick()
    assert.equal(told(), true, version)
  }
})

test('lookAt updates rotation without sending mid-tick player_auth_input; clickBlock uses vanilla sequence', async () => {
  const { connection, clock, client } = joined('1.21.42')
  connection.emit('spawn')
  connection.sent.length = 0
  client.interaction.lookAt({ x: 0.5, y: 101.62, z: 9 })
  assert.deepEqual([client.state.player.rotation.yaw + 0, client.state.player.tick, connection.names()], [0, 0n, []])
  await clock.tick()
  assert.deepEqual([client.state.player.tick, connection.names()], [1n, ['interact', 'mob_equipment', 'player_auth_input']])

  connection.sent.length = 0
  client.interaction.clickBlock({ x: 1, y: 100, z: 2 }, BlockFace.Up, { source: SwingSource.Build })
  assert.deepEqual(connection.names(), ['player_action', 'animate', 'inventory_transaction'])
  await clock.tick()
  assert.deepEqual(connection.names().slice(3), ['player_auth_input']) // the key is down for one tick
  await clock.tick()
  assert.deepEqual(connection.names().slice(4), ['player_action', 'player_auth_input'])
})

test('who eats says it in the next input, and may stop', async () => {
  const { connection, clock, client } = joined('1.26.70', {}, ['apple'])
  connection.emit('spawn')
  client.state.inventory.apply([['inventory 0', { name: 'apple', count: 2, metadata: 0, stackId: 1 }]])
  const starts = async () => { connection.sent.length = 0; await clock.tick(); const [input] = connection.sent.flatMap(p => p.name === 'player_auth_input' ? [p.params.input_data] : []); return Array.isArray(input) && input.includes('start_using_item') }
  client.interaction.useItem()
  assert.deepEqual([await starts(), await starts(), client.state.player.using?.item.name], [true, false, 'apple'])
  connection.sent.length = 0
  client.interaction.releaseItem()
  const [released] = connection.sent
  assert.ok(released?.name === 'inventory_transaction')
  assert.deepEqual([released.params.transaction.transaction_type, client.state.player.using], ['item_release', undefined])
})

test('a rocket in the air, and a trident with Riptide that is held for long enough', async () => {
  const { connection, client } = joined(undefined, {}, ['firework_rocket', 'trident']), { player, inventory } = client.state
  const use = (name: string, nbt?: NBT) => { inventory.apply([['inventory 0', { name, count: 1, metadata: 0, stackId: 1, ...(nbt && { nbt }) }]]); client.interaction.useItem() }
  use('firework_rocket')
  assert.equal(player.rocket, false, 'on the ground')
  player.flags.gliding = true
  connection.sent.length = 0
  use('firework_rocket')
  assert.deepEqual([player.rocket, connection.names()], [true, ['animate', 'inventory_transaction']])
  const thrown = (ticks: bigint) => { player.riptide = 0; use('trident', root({ ench: compounds([{ id: short(30), lvl: short(3) }]) })); player.tick += ticks; client.interaction.releaseItem(); return player.riptide }
  assert.deepEqual([thrown(9n), thrown(10n)], [0, 3])
})

/** A client that stands on stone and looks down at it, with this in its first slot. */
function aiming (version: string, item: string, count = 2) {
  const { connection, clock, client } = joined(version, {}, [item]), { state } = client
  columnAt(state.world, 0, 0)
  setBlock(state.world, { x: 0, y: 99, z: 0 }, state.globals.registry.blocksByName['stone']!.defaultState!)
  state.inventory.apply([['inventory 0', { name: item, count, metadata: 0, stackId: 1, ...(item === 'stone' && { blockId: 1 }) }]])
  state.input.camera.pitch = 90
  connection.emit('spawn')
  connection.sent.length = 0
  const transactions = () => connection.sent.flatMap(p => p.name === 'inventory_transaction' && typeof p.params.transaction.transaction_data === 'object' && 'action_type' in p.params.transaction.transaction_data ? [p.params.transaction.transaction_data.action_type] : [])
  return { connection, clock, client, state, transactions }
}

test('a block that is placed is gone from the hand, and until 1.26.60 the key is used in the air too', () => {
  for (const [version, clicks] of [['1.26.60', ['click_block', 'click_air']], ['1.26.70', ['click_block']]] as const) {
    const { client, state, transactions } = aiming(version, 'stone'), last = state.requests.last
    client.interaction.clickBlock({ x: 0, y: 99, z: 0 })
    assert.deepEqual([transactions(), state.inventory.at(own(0))?.count, state.requests.last], [clicks, 1, last - 2], version)
  }
})

test('what is thrown is tried on the block under the crosshair first', () => {
  const { connection, client, state, transactions } = aiming('1.26.70', 'snowball', 1), last = state.requests.last
  client.interaction.useItem()
  assert.deepEqual([connection.names(), transactions(), state.inventory.at(own(0)), state.requests.last], [['inventory_transaction', 'animate', 'inventory_transaction'], ['click_block', 'click_air'], undefined, last])
})

test('one of the hand is thrown away, or all, or nothing', () => {
  const { connection, client, state } = aiming('1.26.70', 'stick', 3), count = () => state.inventory.at(own(0))?.count
  client.interaction.drop()
  assert.deepEqual([connection.names(), count()], [['animate', 'inventory_transaction'], 2])
  client.interaction.drop(true)
  assert.equal(count(), undefined)
  connection.sent.length = 0
  client.interaction.drop()
  assert.deepEqual(connection.names(), [])
})

test('the off hand is said once when it has changed', async () => {
  const { connection, clock, client } = aiming('1.26.70', 'stick')
  await clock.tick()
  connection.sent.length = 0
  client.state.inventory.apply([[slotKey(OFFHAND), { name: 'shield', count: 1, metadata: 0, stackId: 5 }]])
  client.state.globals.items.register([{ name: 'minecraft:shield', runtime_id: 1100 }])
  await clock.tick(2)
  assert.deepEqual(connection.sent.flatMap(p => p.name === 'mob_equipment' ? [p.params.window_id] : []), ['offhand'])
})

test('the player points at an entity where the physics engine shows it, not where the server has it', async () => {
  const { connection, clock, client } = joined('1.26.70', { physics: { step: () => undefined, shownAt: id => id === 9n ? { x: 0.5, y: 100, z: 2.5 } : undefined } }), { state } = client
  const box = new Map([['boundingbox_width', 1], ['boundingbox_height', 2]]), far = { x: 0.5, y: 100, z: 40 }
  connection.emit('spawn')
  await clock.tick() // what is in the hand is said first, with the target
  connection.sent.length = 0
  for (const id of [8n, 9n]) state.entities.set(id, entityOf('pig', id, { position: far, start: far, metadata: box }))
  await clock.tick(2)
  assert.deepEqual(connection.sent.flatMap(p => p.name === 'interact' ? [p.params.target_entity_id] : []), [9n])
})

test('an entity under the crosshair is said again when the server says something of it, and clicked where it is pointed at', async () => {
  const { connection, clock, client, state } = aiming('1.26.70', 'stick'), position = { x: 0.5, y: 100, z: 2.5 }
  state.input.camera.pitch = 0
  state.entities.set(9n, entityOf('pig', 9n, { position, start: position, metadata: new Map([['boundingbox_width', 1], ['boundingbox_height', 2]]) }))
  await clock.tick(2)
  const over = () => { const said = connection.sent.flatMap(p => p.name === 'interact' && p.params.action_id === 'mouse_over_entity' ? [p.params.target_entity_id] : []); connection.sent.length = 0; return said }
  assert.equal(over().at(-1), 9n)
  connection.emit('packet', { data: { name: 'set_entity_data', params: { runtime_entity_id: 9n, metadata: [], tick: 0n } } })
  await clock.tick()
  assert.deepEqual(over(), [9n])
  client.interaction.clickEntity(9n)
  assert.deepEqual(connection.names(), ['inventory_transaction'])
  client.interaction.select(3)
  assert.deepEqual(over(), [9n])
})

test('the arm swings back when the server swings it, where a swing has a source', async () => {
  const { connection, clock } = aiming('1.26.70', 'stick'), swings = async (params: object) => { connection.sent.length = 0; connection.emit('packet', { data: { name: 'animate', params: { action_id: 'swing_arm', data: 0, ...params } } }); await clock.tick(); return connection.names().filter(name => name === 'animate').length }
  assert.deepEqual([await swings({ runtime_entity_id: 1n, swing_source: 'interact' }), await swings({ runtime_entity_id: 1n }), await swings({ runtime_entity_id: 2n, swing_source: 'interact' })], [1, 0, 0])
})

test('before 1.19 a block that opens takes an action besides, and one that is built on does not', () => {
  for (const [block, sent] of [['crafting_table', true], ['stone', false]] as const) {
    const { connection, client, state } = aiming('1.18.30', 'stone'), position = { x: 0, y: 99, z: 0 }
    setBlock(state.world, position, state.globals.registry.blocksByName[block]!.defaultState!)
    client.interaction.clickBlock(position)
    assert.equal(connection.sent.some(({ name, params }) => name === 'player_action' && 'action' in params && params.action === 'interact_block'), sent, block)
  }
})

test('who eats bites every fourth tick, until 1.19.0 a tick later, also with the click that ends it', async () => {
  for (const [version, bites] of [['1.18.30', [8, 12, 16, 20, 24, 28, 32]], ['1.19.10', [7, 11, 15, 19, 23, 27, 31]]] as const) {
    const { connection, clock, client, state } = aiming(version, 'apple'), since = state.player.tick, found: number[] = []
    client.interaction.useItem()
    for (let i = 0; i <= 36; i++) {
      const stop = i === 32 ? client.input.onTick(() => { stop!(); client.interaction.useItem() }) : undefined
      connection.sent.length = 0
      await clock.tick()
      if (i <= 32 && connection.names().includes('entity_event')) found.push(Number(state.player.tick - since) - 1)
    }
    assert.deepEqual(found, bites, version)
  }
})

test('what the off hand has is said until 1.19.0 an input later', async () => {
  for (const [version, later] of [['1.18.30', 2], ['1.19.10', 1]] as const) {
    const { connection, clock, state } = aiming(version, 'stick')
    await clock.tick(2)
    connection.sent.length = 0
    state.inventory.apply([['offhand 0', { name: 'stick', count: 1, metadata: 0, stackId: 5 }]])
    let ticks = 0
    while (!connection.names().includes('mob_equipment')) { await clock.tick(); ticks++ }
    assert.equal(ticks, later, version)
  }
})

test('that the player no longer points at an entity is said once when the hand changes with it', async () => {
  const { connection, clock, state } = aiming('1.26.70', 'stick'), position = { x: 0.5, y: 100, z: 2.5 }
  state.input.camera.pitch = 0
  state.entities.set(9n, entityOf('pig', 9n, { position, start: position, metadata: new Map([['boundingbox_width', 1], ['boundingbox_height', 2]]) }))
  await clock.tick(2)
  connection.sent.length = 0
  state.entities.delete(9n)
  await clock.tick()
  state.inventory.apply([['inventory 0', undefined]])
  await clock.tick()
  assert.deepEqual(connection.names().filter(name => name !== 'player_auth_input'), ['interact', 'mob_equipment'])
})
