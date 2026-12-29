import assert from 'node:assert/strict'
import { test } from 'node:test'
import { entityOf, joined } from '../../test/support/fake.ts'

test('who is online, near or far', () => {
  const { client, client: { state } } = joined()
  state.listed.set(1n, { name: 'Self', xuid: '1' }).set(20n, { name: 'Near', xuid: '2' }).set(30n, { name: 'Far', xuid: '3' })
  state.entities.set(2n, entityOf('player', 20n))
  assert.deepEqual(client.players.all, [{ uniqueId: 1n, name: 'Self', xuid: '1', entityId: 1n }, { uniqueId: 20n, name: 'Near', xuid: '2', entityId: 2n }, { uniqueId: 30n, name: 'Far', xuid: '3' }])
  assert.deepEqual([client.players.named('Far')?.uniqueId, client.players.named('Nobody')], [30n, undefined])
})
