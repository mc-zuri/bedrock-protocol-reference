import assert from 'node:assert/strict'
import { test } from 'node:test'
import { own } from '../state/inventory.ts'
import { joined } from '../../test/support/fake.ts'

test('what the player has', () => {
  const { client: { inventory } } = joined(), item = inventory.at(own(0))
  assert.deepEqual([item?.name, inventory.items('stick').length, inventory.items(/diamond/).length, inventory.count('stick')], ['stick', 1, 0, 10])
  assert.deepEqual([inventory.find('stick'), inventory.find('stick', 11), inventory.require('stick', 10)], [{ place: own(0), item }, undefined, { place: own(0), item }])
  assert.throws(() => inventory.require('stick', 11), { code: 'not_possible', message: /no 11 stick/ })
})
