import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joined } from '../../test/support/fake.ts'

test('the item in the hand: another one is taken, and used', () => {
  const { connection, client } = joined()
  client.interaction.select(4)
  client.interaction.useItem()
  assert.deepEqual([client.state.player.selected, connection.names()], [4, ['mob_equipment', 'inventory_transaction']])
})

test('it looks at a point, and says so before anything else is sent', () => {
  const { connection, client } = joined()
  client.interaction.lookAt({ x: 0.5, y: 101.62, z: 9 })
  assert.deepEqual([client.state.player.rotation.yaw + 0, connection.names()], [0, ['player_auth_input']])
})
