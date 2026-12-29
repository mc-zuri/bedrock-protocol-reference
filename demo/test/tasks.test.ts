import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ActionError } from '../../src/index.ts'
import { building } from '../../test/support/building.ts'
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

test('it builds what was copied or opened, and goes on with the scaffold that a stopped building has left', async () => {
  const { client, set } = building({ stone: 4 }), said: TaskResult[] = [], tasks = new Tasks(client, result => said.push(result)), corner = { x: 2, y: 101, z: 2 }
  const build = { do: 'build', x: 5, y: 101, z: 5, turns: 1, mirror: false, chests: false, helpers: 0 } as const
  await tasks.run(build)
  assert.match(said.splice(0)[1]?.text ?? '', /Copy something first/)
  set(corner, { name: 'stone', states: {} })
  client.step()
  await tasks.run({ do: 'copy', ...corner, toX: 2, toY: 101, toZ: 2 })
  assert.equal(said.splice(0)[1]?.text, '1 × 1 × 1 blocks. It takes:\n1 stone')
  tasks.open('stone.mcstructure', client.world.copy(corner, corner).write())
  assert.equal(said.splice(0)[0]?.state, 'done')
  const asked: unknown[] = [], scaffold = [{ x: 5, y: 101, z: 4 }]
  client.player.build = (_structure, { at, turns, left, chests }) => {
    asked.push([at, turns, left, chests])
    client.internals.events.tell('buildProgress', { done: 1, total: 2, scaffold })
    return Promise.resolve({ placed: 1, broken: 0, skipped: [{ block: 'water', position: corner, why: 'liquid' }], left: [] })
  }
  await tasks.run(build)
  assert.deepEqual(said.splice(0).map(({ text }) => text), [undefined, '1 of 2', 'Placed 1 blocks\nNot water at 2 101 2: liquid'])
  await tasks.run({ ...build, chests: true })
  const at = { x: 5, y: 101, z: 5 }
  assert.deepEqual(asked, [[at, 1, [], undefined], [at, 1, scaffold, []]])
  said.length = 0
  await tasks.run({ ...build, helpers: 1 })
  assert.match(said.splice(0)[1]?.text ?? '', /Others join only/)
  const helpers = [building({}).client, building({}).client], names: string[] = [], result = { placed: 2, broken: 0, skipped: [], left: [corner] }
  helpers[0]!.player.build = () => Promise.resolve(result)
  helpers[1]!.player.build = () => Promise.reject(new Error('Kicked'))
  const crew = new Tasks(client, one => said.push(one), name => { names.push(name); return Promise.resolve(helpers[names.length - 1]!) })
  crew.open('stone.mcstructure', client.world.copy(corner, corner).write())
  said.length = 0
  await crew.run({ ...build, helpers: 2 })
  assert.deepEqual([names, said.at(-1)?.text, helpers.every(({ closed }) => closed)], [['Helper1', 'Helper2'], 'Placed 3 blocks\nNot water at 2 101 2: liquid\n1 blocks of the scaffold are left\nOne has left: Kicked', true])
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
