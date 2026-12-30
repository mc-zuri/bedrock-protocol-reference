import assert from 'node:assert/strict'
import { test } from 'node:test'
import { building } from '../../test/support/building.ts'
import { BLOCKS, HELD, MORE, Setups, WORN } from '../server/setups.ts'
import type { TaskResult } from '../shared/messages.ts'

function set () {
  const { client } = building({}), lines: string[] = [], said: TaskResult[] = [], leaving = new AbortController()
  // no time goes by, and nothing comes
  client.wait = () => Promise.resolve()
  client.state.globals.items.has = name => !/[^a-z_]|nothing/.test(name)
  return { client, lines, said, leaving, setups: new Setups(client, line => { lines.push(line) }, result => { said.push(result) }, leaving.signal, 'Player') }
}

test('items are given by name, and only those that the version has', () => {
  const { lines, setups } = set()
  setups.give('Minecraft:Stone ', 5000)
  setups.give('iron ingot', Number.NaN)
  assert.throws(() => { setups.give('nothing"; stop', 1) }, /This version has no/)
  setups.gameMode('creative')
  setups.gameMode('creative; stop' as 'creative')
  assert.deepEqual(lines, ['give "Player" stone 2304', 'give "Player" iron_ingot 1', 'gamemode creative "Player"'])
})

test('one setup after another, in one order; one that does not come says so, and none after the logout', async () => {
  const { lines, said, setups, leaving } = set()
  await setups.all(['heal', 'yard', 'portals'])
  assert.deepEqual(said.map(({ task, state }) => `${task} ${state}`), ['yard running', 'yard failed', 'portals running', 'portals failed', 'heal running', 'heal done'])
  assert.match(said[1]!.text!, /crafting_table is missing/)
  assert.ok(BLOCKS.every(([block]) => lines.some(line => line.startsWith('setblock') && line.endsWith(block))))
  assert.equal(lines.filter(line => line.includes('end_portal_frame')).length, 12)
  await setups.run('elytra')
  assert.match(said.at(-1)!.text!, /has not come/)
  lines.length = 0
  leaving.abort()
  await setups.run('gear')
  assert.deepEqual(lines, [])
})

test('the gear is asked for with the enchantments, and tells what has not come', async () => {
  const { lines, said, setups } = set()
  await setups.run('gear')
  const names = [...WORN, ...HELD].map(({ item }) => item)
  for (const item of names) assert.ok(lines.some(line => line.includes(` ${item} 1`)), item)
  assert.ok(lines.includes('enchant "Player" efficiency 5'))
  assert.match(said.at(-1)!.text!, /^Not as wanted: netherite_helmet, /)
  assert.ok(MORE.length + HELD.length <= 36, 'all of it has room')
})
