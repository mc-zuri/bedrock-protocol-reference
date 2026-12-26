import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FURNACE } from '../actions/slots.ts'
import { settled } from '../client/clock.ts'
import { own } from '../state/inventory.ts'
import { playing, stack } from '../../test/support/fake.ts'

test('waits until all is done', async () => {
  const { client, connection, at } = playing('furnace', [[own(0), { name: 'beef', count: 2 }], [own(1), { name: 'coal', count: 1 }]])
  const done = client.screens.open('furnace').smelt({ item: 'beef', fuel: 'coal', count: 2 })
  let ended = false
  void done.then(() => { ended = true })
  await settled()
  connection.receive('inventory_slot', { window_id: 5, slot: FURNACE.output.slot, item: stack('stick', 1, 60) })
  await settled()
  assert.equal(ended, false)
  connection.receive('inventory_slot', { window_id: 5, slot: FURNACE.output.slot, item: stack('stick', 2, 60) })
  assert.equal(at(await done), '2 stick')
})

test('without fuel, and not longer than the limit', async () => {
  const { client, clock } = playing('smoker', [[own(0), { name: 'beef', count: 1 }]])
  const failed = assert.rejects(client.screens.open('furnace').smelt({ item: 'beef', limit: 3 }), /Waited 3 ticks for the furnace/)
  await settled()
  await clock.tick(3)
  await failed
})
