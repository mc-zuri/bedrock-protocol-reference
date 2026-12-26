import assert from 'node:assert/strict'
import { test } from 'node:test'
import { own } from '../state/inventory.ts'
import { joined } from '../../test/support/fake.ts'

test('what the player has', () => {
  const { client } = joined()
  assert.deepEqual([client.inventory.at(own(0))?.name, client.inventory.own('stick').length, client.inventory.count('stick'), client.inventory.require('stick', 10)], ['stick', 1, 10, own(0)])
  assert.throws(() => client.inventory.require('stick', 11), /no 11 stick/)
})
