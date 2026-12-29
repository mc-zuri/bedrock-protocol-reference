import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CURSOR, own } from '../state/inventory.ts'
import { playing } from '../../test/support/fake.ts'

test('swap, drop, take and what does not fit', async () => {
  const { client, at, sent } = playing('container', [[own(0), { name: 'stick', count: 10 }], [own(1), { name: 'diamond', count: 2 }], [{ container: 'container', slot: 3 }, { name: 'planks', count: 5 }]])
  await client.screen('container').swap(own(0), own(1))
  await client.screen('container').drop(own(1), 4)
  assert.deepEqual([at(own(0)), at(own(1)), at((await client.screen('container').take(client.screen('container').slot(3))).place)], ['2 diamond', '6 stick', '5 planks'])
  assert.deepEqual(sent(), [['swap'], ['drop'], ['place']])
  await assert.rejects(client.screen('container').put('egg', CURSOR), /The player has no 1 egg/)
})

test('it closes only while it is the open one', async () => {
  const { client, connection } = playing('container', []), screen = client.screen('container')
  await Promise.all([screen.close(), screen.close()])
  await assert.rejects(screen.move(own(0), own(1)), /The screen container is closed/)
  await assert.rejects(screen.put('stick', own(1)), /closed/)
  assert.deepEqual(connection.names(), ['container_close'])
})
