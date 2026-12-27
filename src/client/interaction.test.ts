import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SwingSource } from '../protocol/codecs/animate.ts'
import { BlockFace } from '../protocol/enums.ts'
import { compounds, root, short } from '../protocol/nbt.ts'
import type { NBT } from '../protocol/packets.ts'
import { own } from '../state/inventory.ts'
import { joined } from '../../test/support/fake.ts'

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
    await clock.tick()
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
  client.interaction.clickBlock({ x: 1, y: 100, z: 2 }, BlockFace.Up, SwingSource.Build)
  assert.deepEqual(connection.names(), ['player_action', 'animate', 'inventory_transaction', 'player_action'])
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
