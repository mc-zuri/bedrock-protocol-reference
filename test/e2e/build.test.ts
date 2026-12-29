// Builds on a real server of every version:
//   BEDROCK_SERVERS=<folder> npm run test:e2e        VERSION=1.26.70 for one of them
import assert from 'node:assert/strict'
import { suite, test } from 'node:test'
import { Site, type Placement } from '../../src/build/placement.ts'
import { matches } from '../../src/build/rules.ts'
import { Structure } from '../../src/build/structure.ts'
import { Client } from '../../src/client/client.ts'
import { connect } from '../../src/client/connection.ts'
import { BedrockPhysicsEngine } from '../../src/physics/bedrock.ts'
import type { Vec3 } from '../../src/protocol/packets.ts'
import { schemaOf } from '../../src/protocol/schema.ts'
import { VERSIONS } from '../../src/protocol/versions.ts'
import { blockKey } from '../../src/state/world.ts'
import { scene } from '../support/scene.ts'
import { installed, startServer } from '../support/server.ts'

const PLAYER = 'Tester'

for (const { build, version, port } of installed(VERSIONS, 29000)) suite(build, { timeout: 600_000 }, () => {
  test('building', async t => {
    const nethernet = version.localeCompare('1.26.60', 'en', { numeric: true }) >= 0
    const server = await startServer(build, port, nethernet ? 'nethernet' : 'raknet')
    try {
      const connection = connect({ host: '127.0.0.1', port, version, username: PLAYER, ...(nethernet ? { transport: 'nethernet', nethernet: { signalling: 'http', onServerKey: () => true } } : { transport: 'raknet' }) })
      const client = new Client(connection, version, { physics: new BedrockPhysicsEngine() }), { player, world, inventory } = client
      await client.join()
      const y = schemaOf(version).protocol >= 475 ? -60 : 4, command = (...lines: string[]) => { for (const line of lines) server.command(line) }
      const goTo = async (x: number, z: number) => {
        command(`tp ${PLAYER} ${x} ${y} ${z}`)
        await client.until(() => Math.hypot(player.position.x - x, player.position.z - z) < 0.1 && client.state.player.onGround && world.blockAt({ x: x + 12, y, z: z + 12 }) !== undefined, 'the teleport', { ticks: 400 })
      }
      /** The command for so many of an item: a bed has its color in it. */
      const some = (name: string, count: number) => `${name.replace(/\[.*/, '')} ${count} ${/color=(\d+)/.exec(name)?.[1] ?? 0}`
      const wrong = (structure: Structure, placement: Placement) => [...new Site(structure, placement).parts()].flatMap(({ at, block }) => {
        const there = world.blockAt(at)
        return there && (matches(block, there) || (block.name === 'air' && there.name === 'air')) ? [] : [`${blockKey(at)}: ${there?.name} ${JSON.stringify(there?.states)}, not ${block.name} ${JSON.stringify(block.states)}`]
      })
      const first = scene(version), here = { x: 2, y, z: 2 }, size = first.size
      command('gamerule domobspawning false', 'gamerule dodaylightcycle false', 'gamerule randomtickspeed 0', 'gamerule sendcommandfeedback false', `clear ${PLAYER}`)
      await goTo(0.5, 0.5)

      await t.test('says what is missing', () => assert.rejects(player.build(first, { at: here }), { name: 'MissingItemsError' }))
      await t.test('builds with what the player has', async () => {
        command(...first.materials().map(({ name, count }) => `give ${PLAYER} ${some(name, count)}`), `give ${PLAYER} dirt 64`, `give ${PLAYER} iron_shovel`)
        await client.until(() => inventory.count('iron_shovel') === 1, 'the items', { ticks: 200 })
        const { skipped } = await player.build(first, { at: here, ticks: 4000 })
        await client.wait(10)
        assert.deepEqual([skipped, wrong(first, { at: here })], [[], []])
      })
      await t.test('builds a copy of it turned, with things from chests, and goes on after a stop', async () => {
        const copy = Structure.read(world.copy(here, { x: here.x + size.x - 1, y: here.y + size.y - 1, z: here.z + size.z - 1 }).write()), placement = { at: { x: 22, y, z: 2 }, turns: 1 } as const
        assert.deepEqual(copy.materials(), first.materials())
        command(`clear ${PLAYER}`)
        await goTo(18.5, 0.5)
        const chests: Vec3[] = [{ x: 18, y, z: 4 }, { x: 18, y, z: 6 }], items = [{ name: 'dirt', count: 64 }, ...copy.materials()]
        for (const [i, chest] of chests.entries()) {
          command(`setblock ${chest.x} ${y} ${chest.z} chest`)
          for (const [slot, { name, count }] of items.filter((_, item) => item % 2 === i).entries()) command(`replaceitem block ${chest.x} ${y} ${chest.z} slot.container ${slot} ${some(name, count)}`)
        }
        command(`give ${PLAYER} dirt 32`)
        await client.until(() => inventory.count('dirt') === 32 && chests.every(chest => world.blockAt(chest)?.name === 'chest'), 'the chests')
        const stop = new AbortController()
        let left: Vec3[] = []
        const off = client.events.on('buildProgress', ({ done, total, scaffold }) => { left = scaffold; if (total - done < 25) stop.abort() })
        await assert.rejects(player.build(copy, { ...placement, chests, signal: stop.signal, ticks: 4000 }), { code: 'cancelled' })
        off()
        const { skipped, placed } = await player.build(copy, { ...placement, chests, left, ticks: 4000 })
        await client.wait(10)
        assert.deepEqual([skipped, wrong(copy, placement)], [[], []])
        assert.ok(placed < 30, `${placed} blocks placed after the stop`)
      })
      assert.deepEqual(client.problems, [])
      client.disconnect()
    } finally { await server.stop() }
  })
})
