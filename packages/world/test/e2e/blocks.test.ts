// The blocks of a real server of every version, against the ones that the client knows from its packets:
//   BEDROCK_SERVERS=<folder> npm run test:e2e        VERSION=1.26.70 for one of them, SHARD=1/4 for a part of them,
//   RECORD=<folder> keeps what the server sends
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { suite, test } from 'node:test'
import { connect, schemaOf, VERSIONS, type Vec3 } from '@bedrock-reference/core'
import { InventoryClient } from '@bedrock-reference/inventory'
import { installed, startServer } from '@bedrock-reference/testing'
import { WorldClient } from '../../src/client.ts'
import { blockKey } from '../../src/state.ts'

const PLAYER = 'Tester'
/** A folder for the packets of the server, which scripts/import.ts makes fixtures of. */
const { RECORD } = process.env
const [shard = 1, shards = 1] = (process.env['SHARD'] ?? '1/1').split('/').map(Number)
const builds = installed(VERSIONS)
const servers = builds.filter((_, i) => i % shards === shard - 1)

servers.forEach(({ build, version }) => suite(build, { timeout: 180_000 }, () => {
  test('blocks', async t => {
    // its own port on every run: another shard or version can run at the same time
    const port = 21000 + VERSIONS.indexOf(version) * 8 + builds.filter(b => b.version === version).findIndex(b => b.build === build) * 2
    const nethernet = version.localeCompare('1.26.60', 'en', { numeric: true }) >= 0
    const server = await startServer(build, port, nethernet ? 'nethernet' : 'raknet')
    try {
      const connection = connect({ host: '127.0.0.1', port, version, username: PLAYER, ...(nethernet ? { transport: 'nethernet', nethernet: { signalling: 'http', onServerKey: () => true } } : { transport: 'raknet' }) })
      const world = new WorldClient(connection, version), player = new InventoryClient(connection, version)
      /** Entities by their unique id, also when they are gone. */
      const entities = new Set<bigint>()
      connection.on('packet', ({ data: { name, params } }) => { if (name === 'add_entity') entities.add(BigInt(params.unique_id ?? params.entity_id_self ?? 0)) })
      const kept: string[] = []
      if (RECORD) connection.on('packet', ({ fullBuffer }) => { if (fullBuffer) kept.push(fullBuffer.toString('hex')) })
      let spawned = false
      connection.on('spawn', () => { spawned = true })
      await player.until(() => spawned, 'the spawn', 600)
      player.start()

      // from 1.18 the world goes down to -64: there the sections have negative numbers
      const y = schemaOf(version).protocol >= 475 ? -50 : 14
      const name = (position: Vec3) => world.blockAt(position)?.replace(/\[.*/, '')
      const command = (...lines: string[]) => { for (const line of lines) server.command(line) }
      const goTo = async (x: number) => {
        command(`tp ${PLAYER} ${x + 0.5} ${y + 1} 0.5`)
        await player.until(() => Math.abs(player.state.position.x - x - 0.5) < 0.1, `the teleport to ${x}`, 200)
        await player.until(() => name({ x, y, z: 0 }) !== undefined, `the chunks at ${x}`, 400)
      }
      command('gamerule domobspawning false', 'gamerule randomtickspeed 0')
      await goTo(0)
      await player.wait(20) // the sections
      command(`fill -5 ${y} -5 5 ${y} 5 stone`, `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
      await player.until(() => name({ x: 0, y, z: 0 }) === 'stone', 'the floor')

      await t.test('one block', async () => {
        const at = { x: 3, y: y + 1, z: 3 }
        command(`setblock 3 ${y + 1} 3 gold_block`)
        await player.until(() => name(at) === 'gold_block', 'the block')
      })
      await t.test('many blocks, in two sections', async () => {
        command(`fill -3 ${y} -4 -2 ${y + 6} -3 iron_block`)
        const all = Array.from({ length: 7 }, (_, i) => ({ x: -3, y: y + i, z: -4 }))
        await player.until(() => all.every(at => name(at) === 'iron_block'), 'the blocks')
      })
      await t.test('sand that falls is an entity, and lands', async () => {
        command(`setblock 4 ${y + 5} -3 sand`)
        const landed = { x: 4, y: y + 1, z: -3 }
        await player.until(() => name(landed) === 'sand', 'the sand')
        assert.equal(name({ ...landed, y: y + 5 }), 'air')
        const { falling } = world.state
        assert.ok(falling.size > 0, 'no synced update')
        for (const id of falling.keys()) assert.ok(entities.has(id), `no entity has the id ${id}`)
      })
      await t.test('a chest is open', async () => {
        const chest = { x: 2, y: y + 1, z: 0 }
        command(`setblock 2 ${y + 1} 0 chest`)
        await player.until(() => name(chest) === 'chest', 'the chest')
        await player.openBlock(chest)
        await player.until(() => world.state.viewers.get(blockKey(chest)) === 1, 'the lid to open')
        await player.close()
        await player.until(() => !world.state.viewers.has(blockKey(chest)), 'the lid to close')
        assert.ok(world.state.blockEntities.has(blockKey(chest)), 'no NBT of the chest')
      })
      const places = [0, 1].flatMap(layer => Array.from({ length: 32 * 32 * 48 }, (_, i) => ({ x: (i & 31) - 16, y: y - 14 + (i >> 10), z: ((i >> 5) & 31) - 16, layer })))
      const blocks = () => places.map(at => world.blockAt(at, at.layer))
      const comeBack = async (from: number) => {
        const known = blocks()
        await goTo(from)
        await player.until(() => name({ x: 0, y, z: 0 }) === undefined, 'the columns to go')
        await goTo(0)
        await player.until(() => name({ x: 0, y, z: 0 }) === 'stone' && name({ x: -3, y, z: -4 }) === 'iron_block', 'the columns to come back', 400)
        await player.wait(20) // the other sections
        const different = blocks().flatMap((is, i) => is === known[i] ? [] : [`${JSON.stringify(places[i])}: ${known[i]}, and then ${is}`])
        assert.deepEqual([different.length, different.slice(0, 5)], [0, []])
      }
      await t.test('the server sends the same blocks again', () => comeBack(3000))
      await t.test('and with the cache of the client', async () => {
        connection.queue('client_cache_status', { enabled: true })
        await comeBack(-3000)
        assert.ok(world.state.blobs.size > 0, 'no blobs')
        const { size } = world.state.blobs
        await comeBack(-3000)
        assert.ok(world.state.blobs.size < size * 1.5, 'the server has sent the same blobs again')
      })
      assert.deepEqual(world.errors, [])
      assert.deepEqual(player.unread, [])
      if (RECORD) {
        mkdirSync(RECORD, { recursive: true })
        writeFileSync(join(RECORD, `${version}.txt`), [build, ...kept].join('\n'))
      }
      player.disconnect()
    } finally { await server.stop() }
  })
}))
