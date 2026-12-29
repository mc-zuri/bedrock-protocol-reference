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
  await assert.rejects(client.screen('container').put('egg', CURSOR), { code: 'not_possible', message: 'The player has no egg' })
})

test('it closes only while it is the open one', async () => {
  const { client, connection } = playing('container', [[own(0), { name: 'stick', count: 1 }]]), screen = client.screen('container')
  await Promise.all([screen.close(), screen.close()])
  await assert.rejects(screen.move(own(0), own(1)), /The screen container is closed/)
  await assert.rejects(screen.put('stick', own(1)), /closed/)
  assert.deepEqual(connection.names(), ['container_close'])
})

test('put: from as many stacks as it takes, all of it or an error', async () => {
  const slot = (n: number) => ({ container: 'container', slot: n }) as const
  const { client, at, sent } = playing('container', [[own(0), { name: 'stick', count: 40 }], [own(1), { name: 'stick', count: 40 }], [slot(3), { name: 'diamond', count: 5 }]]), screen = client.screen('container')
  assert.deepEqual([await screen.put('stick', slot(0), 50), at(slot(0)), at(own(1))], [50, '50 stick', '30 stick'])
  assert.deepEqual([await screen.put('stick', slot(0)), await screen.put('stick', slot(0))], [14, 0])
  await assert.rejects(screen.put('stick', slot(1), 17), { message: 'There are 16 stick, not 17' })
  await assert.rejects(screen.put('stick', slot(3)), { code: 'not_possible', message: 'There is 5 diamond in container 3' })
  assert.equal(sent().length, 3)
})

test('take: onto the same items first, and one after the other', async () => {
  const slot = (n: number) => ({ container: 'container', slot: n }) as const
  const { client, at } = playing('container', [[own(2), { name: 'stick', count: 60 }], [slot(0), { name: 'stick', count: 10 }], [slot(1), { name: 'diamond', count: 5 }]]), screen = client.screen('container')
  const [sticks, diamonds] = await Promise.all([screen.take(slot(0)), screen.take(slot(1), 2)])
  assert.deepEqual([sticks.place, sticks.item.count, diamonds.place, diamonds.item.count], [own(2), 10, own(1), 2])
  assert.deepEqual([own(0), own(1), own(2), slot(0), slot(1)].map(at), ['6 stick', '2 diamond', '64 stick', undefined, '3 diamond'])
  await assert.rejects(screen.take(slot(0)), { code: 'not_possible', message: 'There is nothing in container 0' })
  await assert.rejects(screen.take(slot(1), 4), { message: 'There are 3 diamond, not 4' })
})
