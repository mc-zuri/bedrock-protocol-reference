import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SwingSource } from '../protocol/codecs/animate.ts'
import { BlockFace } from '../protocol/enums.ts'
import { compounds, root, short } from '../protocol/nbt.ts'
import type { NBT } from '../protocol/packets.ts'
import { joined } from '../../test/support/fake.ts'

test('the item in the hand: another one is taken, and used', () => {
  const { connection, client } = joined()
  client.interaction.select(4)
  client.interaction.useItem()
  assert.deepEqual([client.state.player.selected, connection.names()], [4, ['mob_equipment', 'inventory_transaction']])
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

test('lookAt updates rotation without sending mid-tick player_auth_input; clickBlock uses vanilla sequence', async () => {
  const { connection, clock, client } = joined('1.21.42')
  connection.emit('spawn')
  connection.sent.length = 0
  client.interaction.lookAt({ x: 0.5, y: 101.62, z: 9 })
  assert.deepEqual([client.state.player.rotation.yaw + 0, client.state.player.tick, connection.names()], [0, 0n, []])
  await clock.tick()
  assert.deepEqual([client.state.player.tick, connection.names()], [1n, ['mob_equipment', 'player_auth_input']])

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
