import assert from 'node:assert/strict'
import { test } from 'node:test'
import { settled } from '../client/clock.ts'
import { own } from '../state/inventory.ts'
import { playing } from '../../test/support/fake.ts'

test('waits until every potion has changed', async () => {
  const { client, connection, state } = playing('brewing_stand', [[own(0), { name: 'potion', count: 1 }], [own(1), { name: 'potion', count: 1 }], [own(2), { name: 'nether_wart', count: 1 }], [own(3), { name: 'blaze_powder', count: 1 }]])
  const done = client.screens.open('brewing_stand').brew({ ingredient: 'nether_wart', bottle: 'potion', bottles: 2 })
  await settled()
  const brewed = (slot: number) => {
    const item = state.inventory.at({ container: 'brewing_result', slot })
    assert.ok(item)
    state.inventory.setSlot('open', slot, { ...item, metadata: 4 })
    connection.receive('container_set_data', { window_id: 5, property: 0, value: 0 })
  }
  brewed(1)
  await settled()
  brewed(2)
  assert.deepEqual((await done).map(place => state.inventory.at(place)?.metadata), [4, 4])
})

test('one bottle, and other fuel', async () => {
  const { client, clock, at } = playing('brewing_stand', [[own(0), { name: 'potion', count: 1 }], [own(1), { name: 'nether_wart', count: 1 }], [own(2), { name: 'stick', count: 1 }]])
  const failed = assert.rejects(client.screens.open('brewing_stand').brew({ ingredient: 'nether_wart', bottle: 'potion', fuel: 'stick', ticks: 9 }), /the brewing stand/)
  await settled()
  await clock.tick(9)
  await failed
  assert.equal(at({ container: 'brewing_fuel', slot: 4 }), '1 stick')
})
