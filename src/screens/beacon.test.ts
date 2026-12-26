import assert from 'node:assert/strict'
import { test } from 'node:test'
import { own } from '../state/inventory.ts'
import { playing } from '../../test/support/fake.ts'

test('pays, and has no second effect unless it is asked for', async () => {
  const { client, connection, at } = playing('beacon', [[own(0), { name: 'emerald', count: 3 }]])
  await client.screens.open('beacon').pay({ payment: 'emerald', primary: 1 })
  await client.screens.open('beacon').pay({ payment: 'emerald', primary: 1, secondary: 10 })
  assert.equal(at(own(0)), '1 emerald')
  assert.deepEqual(connection.requests().flatMap(r => r.actions).flatMap(a => 'secondary_effect' in a ? [a.secondary_effect] : []), [0, 10])
})
