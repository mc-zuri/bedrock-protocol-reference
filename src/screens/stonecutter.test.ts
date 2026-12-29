import assert from 'node:assert/strict'
import { test } from 'node:test'
import { settled } from '../client/clock.ts'
import { own } from '../state/inventory.ts'
import { playing, recipe } from '../../test/support/fake.ts'

test('one request, or one for each time on versions that cannot say how often', async () => {
  const recipes = [recipe(5, 'stonecutter', ['stone'], [{ name: 'stone_block_slab', count: 2, metadata: 1 }]), recipe(6, 'stonecutter', ['stone'], [{ name: 'stone_block_slab', count: 2, metadata: 5 }])]
  for (const [version, requests] of [['1.21.42', 1], ['1.20.10', 3]] as const) {
    const { client, at, sent } = playing('stonecutter', [[own(0), { name: 'stone', count: 4 }]], { version, recipes, more: ['stone_block_slab'] })
    assert.equal(at((await client.screens.open('stonecutter').cut({ item: 'stone', result: 'stone_block_slab', times: 3 })).place), '6 stone_block_slab')
    assert.equal(sent().length, 1 + requests)
    const { place: to } = await client.screens.open('stonecutter').cut({ item: 'stone', result: item => item.metadata === 5 })
    assert.equal(client.inventory.at(to)?.metadata, 5)
  }
})

test('a server that accepts and moves nothing', async () => {
  const { client, connection } = playing('stonecutter', [[own(0), { name: 'stone', count: 4 }]])
  connection.accepts = false
  const failed = assert.rejects(client.screens.open('stonecutter').cut({ item: 'stone', result: 'stone' }), /The stonecutter is empty/)
  await settled()
  connection.answer(-1)
  await failed
})
