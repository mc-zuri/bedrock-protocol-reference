import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { FakeConnection } from '../../test/support/fake-connection.ts'
import type { Structure } from '../build/structure.ts'
import type { BuildOptions, BuildResult } from '../build/builder.ts'
import { Client } from './client.ts'
import { ManualClock } from './clock.ts'
import { Crew } from './crew.ts'

const OPTIONS = { host: 'localhost', port: 19132, version: '1.21.42' }

test('they join one after the other, and leave together', async t => {
  t.mock.method(createRequire(import.meta.url)('bedrock-protocol') as { createClient: () => FakeConnection }, 'createClient', () => new FakeConnection())
  const joined: Client[] = [], clock = new ManualClock()
  let refuses = false
  t.mock.method(Client.prototype, 'join', function (this: Client) { joined.push(this); return refuses && joined.length === 2 ? Promise.reject(new Error('It is full')) : Promise.resolve(this) })
  const players = ['One', 'Two'].map(username => ({ ...OPTIONS, username, clock }))
  {
    using crew = await Crew.connect(players)
    assert.deepEqual([crew.clients.length, joined.some(({ closed }) => closed)], [2, false])
  }
  assert.ok(joined.every(({ closed }) => closed))
  joined.length = 0
  refuses = true
  await assert.rejects(Crew.connect(players), /It is full/)
  assert.equal(joined[0]?.closed?.code, 'disconnected')
})

test('what they have built together, and who has not stayed', async () => {
  const position = { x: 1, y: 2, z: 3 }, skipped = [{ position, block: 'water', why: 'liquid' }], result = { placed: 2, broken: 1, skipped, left: [position] }, boards: unknown[] = []
  const player = (does: () => Promise<BuildResult>) => ({ player: { build: (_: Structure, { board }: BuildOptions) => { boards.push(board); return does() } } }) as unknown as Client
  const fails = () => Promise.reject(new Error('gone')), works = () => Promise.resolve(result), at = { at: position }, structure = {} as Structure
  const last = player(fails), { lost, ...all } = await new Crew([player(works), player(works), last]).build(structure, at)
  assert.deepEqual(all, { placed: 4, broken: 2, skipped, left: [position] })
  assert.deepEqual([lost.map(({ client, error }) => [client === last, String(error)]), new Set(boards).size], [[[true, 'Error: gone']], 1])
  await assert.rejects(new Crew([last]).build(structure, at), /gone/)
})
