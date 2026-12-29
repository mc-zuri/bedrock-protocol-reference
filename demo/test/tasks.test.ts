import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ActionError } from '../../src/index.ts'
import { entityOf, FakeServer, joined, playing, recipe } from '../../test/support/fake.ts'
import type { TaskResult } from '../shared/messages.ts'
import { Hands } from '../server/hands.ts'
import { Packets } from '../server/packets.ts'
import { Tasks } from '../server/tasks.ts'

test('a plan tells its steps and what is missing, and an error its code', async () => {
  const { client } = playing(undefined, [], { recipes: [recipe(1, 'crafting_table', ['diamond', 'stick'], [{ name: 'iron_sword', count: 1 }])] }), said: TaskResult[] = []
  const tasks = new Tasks(client, result => said.push(result))
  await tasks.run({ do: 'plan', item: 'iron_sword', count: 1 })
  assert.deepEqual(said.splice(0).map(({ state }) => state), ['running', 'done'])
  await tasks.run({ do: 'plan', item: 'planks', count: 1 })
  assert.equal(said.splice(0)[1]?.code, 'not_possible')
  await tasks.run({ do: 'smelt', item: 'stick', fuel: '', count: 1 })
  assert.match(said.splice(0)[1]?.text ?? '', /No furnace/)
})

test('one at a time, until it is cancelled', async () => {
  const { client } = joined(), said: TaskResult[] = [], tasks = new Tasks(client, result => said.push(result))
  client.player.goto = (_to, { signal } = {}) => new Promise((_resolve, reject) => { signal!.addEventListener('abort', () => { reject(new ActionError('cancelled', 'Stopped')) }) })
  const first = tasks.run({ do: 'goto', x: 1, y: 2, z: 3 })
  await tasks.run({ do: 'consume' })
  tasks.cancel()
  await first
  assert.deepEqual(said, [{ task: 'goto', state: 'running' }, { task: 'goto', state: 'failed', text: 'Stopped', code: 'cancelled' }])
})

test('it follows the nearest of a type, and eats by itself until that is switched off', async () => {
  const { client } = joined(), said: TaskResult[] = [], tasks = new Tasks(client, result => said.push(result)), followed: bigint[] = []
  client.player.follow = id => { followed.push(id); return Promise.resolve() }
  await tasks.run({ do: 'follow', entity: 'cow' })
  assert.match(said.splice(0)[1]?.text ?? '', /No cow is near/)
  client.state.entities.set(5n, entityOf('cow', 50n))
  await tasks.run({ do: 'follow', entity: 'cow' })
  assert.deepEqual([followed, said[1]?.state], [[5n], 'done'])
  let eating = 0
  client.player.eatWhenHungry = () => { eating++; return () => { eating-- } }
  tasks.eatWhenHungry(true)
  tasks.eatWhenHungry(true)
  assert.equal(eating, 1)
  tasks.eatWhenHungry(false)
  assert.equal(eating, 0)
})

test('the last packets, those of each tick on one line', () => {
  const connection = new FakeServer(), packets = new Packets(connection)
  connection.queue('player_auth_input', {} as never)
  for (const tick of [2, 3]) {
    packets.tick = tick
    connection.queue('player_auth_input', {} as never)
    connection.queue('interact', {} as never)
  }
  assert.deepEqual(packets.last, [{ name: 'player_auth_input', out: true, tick: 3, count: 3 }, { name: 'interact', out: true, tick: 3, count: 2 }])
  assert.equal(connection.sent.length, 5)
})

test('the hands do nothing in the world while a screen is open', async () => {
  const { client } = playing('container', []), hands = new Hands(client)
  let used = 0
  client.player.useItem = () => { used++ }
  hands.attack(true)
  await hands.use(true)
  assert.deepEqual([client.state.input.attack ?? false, used], [false, 0])
  client.state.screen.window = undefined
  await hands.use(true)
  hands.attack(true)
  assert.deepEqual([client.state.input.attack, used], [true, 1])
  hands.release()
  assert.equal(client.state.input.attack, false)
})
