// Two players on one build, on a real server:
//   BEDROCK_SERVERS=<folder> npm run test:e2e        VERSION=1.26.70 for one of them
import assert from 'node:assert/strict'
import { suite, test } from 'node:test'
import { Site } from '../../src/build/placement.ts'
import { matches } from '../../src/build/rules.ts'
import { Crew, type Client } from '../../src/index.ts'
import { schemaOf } from '../../src/protocol/schema.ts'
import { VERSIONS } from '../../src/protocol/versions.ts'
import { builderOf } from '../support/scene.ts'
import { installed, startServer } from '../support/server.ts'

const PLAYERS = ['One', 'Two']

/** A house of stone with a flat roof and two floors, each with a way in. */
function house (version: string) {
  const { fill: box, take } = builderOf(version)
  box({ x: 0, y: 0, z: 0 }, { x: 11, y: 6, z: 5 }, 'stone')
  for (const y of [0, 4]) box({ x: 1, y, z: 1 }, { x: 10, y: y ? 5 : 2, z: 4 }, 'air')
  box({ x: 3, y: 0, z: 0 }, { x: 3, y: 1, z: 0 }, 'air')
  box({ x: 8, y: 0, z: 5 }, { x: 8, y: 1, z: 5 }, 'air')
  box({ x: 8, y: 4, z: 0 }, { x: 8, y: 5, z: 0 }, 'air')
  return take({ x: 12, y: 7, z: 6 })
}

for (const { build, version, port } of installed(VERSIONS, 31000)) suite(build, { timeout: 600_000 }, () => {
  test('two players build', async () => {
    const nethernet = version.localeCompare('1.26.60', 'en', { numeric: true }) >= 0
    const server = await startServer(build, port, nethernet ? 'nethernet' : 'raknet')
    try {
      const crew = await Crew.connect(PLAYERS.map(username => ({ host: '127.0.0.1', port, version, username, ...(nethernet ? { transport: 'nethernet', nethernet: { signalling: 'http', onServerKey: () => true } } : { transport: 'raknet' }) })))
      const [one, two] = crew.clients as [Client, Client], y = schemaOf(version).protocol >= 475 ? -60 : 4
      const command = (...lines: string[]) => { for (const line of lines) server.command(line) }, structure = house(version), at = { x: 4, y, z: 4 }, [stone] = structure.materials()
      command('gamerule domobspawning false', 'gamerule sendcommandfeedback false', ...PLAYERS.flatMap((name, i) => [`clear ${name}`, `tp ${name} ${i * 14}.5 ${y} 1.5`, `give ${name} stone ${Math.ceil(stone!.count * 0.7)}`, `give ${name} dirt 64`]))
      for (const { inventory, world, limits: { answer } } of crew.clients) await one.until(() => inventory.count('dirt') === 64 && world.blockAt({ x: 18, y, z: 12 }) !== undefined, 'the items', { ticks: answer * 4 })
      const from = one.state.player.tick, { placed, skipped, left, lost } = await crew.build(structure, { at, ticks: 6000 })
      await one.wait(10)
      const wrong = (client: Client) => [...new Site(structure, { at }).parts()].flatMap(({ at: cell, block }) => { const there = client.world.blockAt(cell); return there && matches(block, there) ? [] : [`${cell.x} ${cell.y} ${cell.z}: ${there?.name}, not ${block.name}`] })
      console.log(version, { placed, ticks: Number(one.state.player.tick - from), left: crew.clients.map(({ inventory }) => inventory.count('stone')) })
      assert.deepEqual([skipped, left, lost, wrong(one), wrong(two)], [[], [], [], [], []])
      assert.equal(placed, stone!.count)
      const has = crew.clients.map(({ inventory }) => inventory.count('stone')), had = Math.ceil(stone!.count * 0.7)
      assert.ok(has.every(count => count < had * 0.6), `both have built: ${has.join(' and ')} of ${had} are left`)
      assert.deepEqual(crew.clients.flatMap(({ problems }) => problems), [])
      crew.disconnect()
    } finally { await server.stop() }
  })
})
