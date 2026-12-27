import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SwingSource } from '../protocol/codecs/animate.ts'
import { BlockFace } from '../protocol/enums.ts'
import { joined } from '../../test/support/fake.ts'

test('the item in the hand: another one is taken, and used', () => {
  const { connection, client } = joined()
  client.interaction.select(4)
  client.interaction.useItem()
  assert.deepEqual([client.state.player.selected, connection.names()], [4, ['mob_equipment', 'inventory_transaction']])
})

test('lookAt updates rotation without sending mid-tick player_auth_input; clickBlock uses vanilla sequence', async () => {
  const { connection, clock, client } = joined('1.21.42')
  connection.emit('spawn')
  connection.sent.length = 0
  client.interaction.lookAt({ x: 0.5, y: 101.62, z: 9 })
  assert.deepEqual([client.state.player.rotation.yaw + 0, client.state.player.tick, connection.names()], [0, 0n, []])
  await clock.tick()
  assert.deepEqual([client.state.player.tick, connection.names()], [1n, ['player_auth_input']])

  connection.sent.length = 0
  client.interaction.clickBlock({ x: 1, y: 100, z: 2 }, BlockFace.Up, SwingSource.Build)
  assert.deepEqual(connection.names(), ['player_action', 'animate', 'inventory_transaction', 'player_action'])
})
