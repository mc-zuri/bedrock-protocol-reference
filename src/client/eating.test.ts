import assert from 'node:assert/strict'
import { test } from 'node:test'
import { itemStates, playing } from '../../test/support/fake.ts'
import { own } from '../state/inventory.ts'
import type { EatOptions } from './eating.ts'

const settled = () => new Promise(setImmediate)
const some = (name: string, count = 3) => ({ name, count })

/** A hungry player with these items; the server takes what it eats. */
function hungry (items: Parameters<typeof playing>[1], options?: EatOptions, food = 8) {
  const game = playing(undefined, items), { client, clock, state, connection } = game, send = client.send.bind(client)
  client.send = (name, params) => {
    send(name, params)
    if (name === 'interact' && 'action_id' in params && params.action_id === 'open_inventory') queueMicrotask(() => { connection.receive('container_open', { window_id: 1, window_type: 'inventory', coordinates: { x: 0, y: 0, z: 0 }, runtime_entity_id: 1n }) })
  }
  state.globals.items.register(itemStates(['bread', 'cooked_beef', 'cookie', 'golden_apple', 'rotten_flesh', 'cooked_chicken']))
  state.player.attributes.set('minecraft:player.hunger', food)
  connection.emit('spawn')
  const eaten: string[] = [], stop = client.player.eatWhenHungry(options)
  const run = async (ticks: number) => {
    for (let i = 0; i < ticks; i++) {
      const { using, selected, tick } = state.player, item = state.inventory.at(own(selected))
      if (using?.until !== undefined && tick >= using.until - 1n && item) {
        eaten.push(item.name)
        state.inventory.apply([[`inventory ${selected}`, item.count > 1 ? { ...item, count: item.count - 1 } : undefined]])
        state.player.attributes.set('minecraft:player.hunger', state.player.attributes.get('minecraft:player.hunger')! + 5)
      }
      await clock.tick()
      await settled()
    }
  }
  return { ...game, eaten, run, stop }
}

test('it eats until it is not hungry, and has in the hand what it had', async () => {
  const { run, eaten, stop, state } = hungry([[own(0), some('stick')], [own(3), some('bread')]])
  await run(120)
  assert.deepEqual([eaten, state.player.selected], [['bread', 'bread'], 0])
  stop()
  state.player.attributes.set('minecraft:player.hunger', 2)
  await run(120)
  assert.equal(eaten.length, 2)
})

test('it eats what fits, and nothing that harms or is worth more', async () => {
  const { run, eaten } = hungry([[own(0), some('rotten_flesh')], [own(1), some('golden_apple')], [own(2), some('cookie')], [own(4), some('cooked_chicken')], [own(5), some('cooked_beef')]], undefined, 13)
  await run(45)
  assert.deepEqual(eaten, ['cooked_chicken'])
  // all are too much: the one with the least waste
  const nearly = hungry([[own(0), some('cooked_beef')], [own(1), some('cooked_chicken')]], { below: 20 }, 18)
  await nearly.run(45)
  assert.deepEqual(nearly.eaten, ['cooked_chicken'])
  const apples = hungry([[own(0), some('bread')], [own(1), some('golden_apple')]], { food: 'golden_apple' }, 13)
  await apples.run(45)
  assert.deepEqual(apples.eaten, ['golden_apple'])
})

test('it waits while something else is done, and looks again later when it has nothing', async () => {
  const { run, eaten, client, state } = hungry([[own(0), some('stick')]])
  // the server has not said yet how hungry it is
  state.player.attributes.delete('minecraft:player.hunger')
  await run(2)
  state.player.attributes.set('minecraft:player.hunger', 8)
  await run(10)
  assert.deepEqual(eaten, [])
  state.inventory.apply([['inventory 1', { name: 'bread', count: 1, metadata: 0, stackId: 9 }]])
  let done = () => {}
  const busy = client.internals.turns.take(() => new Promise<void>(resolve => { done = resolve }))
  await run(150)
  assert.deepEqual([eaten, state.player.selected], [[], 0])
  done()
  await busy
  await run(45)
  assert.deepEqual([eaten, state.player.selected], [['bread'], 0])
})

test('food from the inventory changes places with what is in the hand, and back', async () => {
  const bar = Array.from({ length: 9 }, (_, slot) => [own(slot as 0), some('stick', slot + 1)] as [ReturnType<typeof own>, { name: string, count: number }])
  const { run, eaten, state, at } = hungry([...bar, [own(20), some('bread', 9)]])
  await run(140)
  assert.deepEqual([eaten, state.player.selected, at(own(0))], [['bread', 'bread'], 0, '1 stick'])
})

test('an empty hand is empty again, and what is not eaten is tried later', async () => {
  const { run, eaten, state } = hungry([[own(3), some('bread', 1)]])
  await run(60)
  assert.deepEqual([eaten, state.player.selected], [['bread'], 0])
  const { connection, client, clock, state: { player } } = playing(undefined, [[own(0), some('bread')]])
  connection.emit('spawn')
  player.attributes.set('minecraft:player.hunger', 5)
  client.player.eatWhenHungry()
  for (let i = 0; i < 80 + client.limits.answer; i++) { await clock.tick(); await settled() }
  assert.equal(client.internals.turns.isBusy, false)
})
