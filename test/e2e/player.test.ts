// What a player does on a real server of every version: equips, eats, throws away, digs, whispers, fishes and sleeps.
//   BEDROCK_SERVERS=<folder> npm run test:e2e        VERSION=1.26.70 for one of them, SHARD=1/4 for a part of them
import assert from 'node:assert/strict'
import { suite, test } from 'node:test'
import { Client } from '../../src/client/client.ts'
import { connect } from '../../src/client/connection.ts'
import { BedrockPhysicsEngine } from '../../src/physics/bedrock.ts'
import { schemaOf } from '../../src/protocol/schema.ts'
import { VERSIONS } from '../../src/protocol/versions.ts'
import { OFFHAND, own } from '../../src/state/inventory.ts'
import { installed, startServer } from '../support/server.ts'

const PLAYER = 'Tester'
const [shard = 1, shards = 1] = (process.env['SHARD'] ?? '1/1').split('/').map(Number)
const servers = installed(VERSIONS, 23000).filter((_, i) => i % shards === shard - 1)

for (const { build, version, port } of servers) suite(build, { timeout: 240_000 }, () => {
  test('the player', async t => {
    const nethernet = version.localeCompare('1.26.60', 'en', { numeric: true }) >= 0
    const server = await startServer(build, port, nethernet ? 'nethernet' : 'raknet')
    try {
      const client = new Client(connect({ host: '127.0.0.1', port, version, username: PLAYER, ...(nethernet ? { transport: 'nethernet', nethernet: { signalling: 'http', onServerKey: () => true } } : { transport: 'raknet' }) }), version, { physics: new BedrockPhysicsEngine() })
      await client.join()
      const { inventory, interaction, world, status, state: { player, input } } = client, y = schemaOf(version).protocol >= 475 ? -50 : 14
      const command = (...lines: string[]) => { for (const line of lines) server.command(line) }
      const name = (x: number, up: number, z: number) => world.blockAt({ x, y: y + up, z })?.replace(/\[.*/, '')
      const has = async (item: string, count: number) => {
        command(`give ${PLAYER} ${item} ${count}`)
        await client.until(() => inventory.count(item) === count, item, { ticks: 200 })
      }
      command('gamerule domobspawning false', 'gamerule dodaylightcycle false', `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
      await client.until(() => Math.abs(player.position.x - 0.5) < 0.1 && name(0, 0, 0) !== undefined, 'the teleport', { ticks: 400 })
      await client.wait(20)
      command(`fill -6 ${y - 3} -6 6 ${y} 12 stone`, `fill -3 ${y - 2} 3 3 ${y} 10 water`, `fill -6 ${y + 1} -6 6 ${y + 5} 12 air`, `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
      await client.until(() => name(0, 0, 0) === 'stone' && name(0, 0, 5) === 'water', 'the pool', { ticks: 200 })

      await t.test('equips and takes off', async () => {
        await has('iron_helmet', 1)
        await has('shield', 1)
        await has('stick', 10)
        await inventory.equip('iron_helmet', 'head')
        await inventory.equip('shield', 'offhand')
        await inventory.equip('stick')
        assert.deepEqual([inventory.at({ container: 'armor', slot: 0 })?.name, inventory.at(OFFHAND)?.name, inventory.at(own(player.selected))?.name], ['iron_helmet', 'shield', 'stick'])
        await inventory.unequip('head')
        assert.equal(inventory.at({ container: 'armor', slot: 0 }), undefined)
      })
      await t.test('throws away', async () => {
        await inventory.toss('stick', 3)
        assert.equal(inventory.count('stick'), 7)
        command(`kill @e[type=item]`)
      })
      await t.test('equips and throws away with a chest open, two at once', async () => {
        await has('iron_helmet', 1)
        command(`setblock 2 ${y + 1} 0 chest`)
        await client.until(() => name(2, 1, 0) === 'chest', 'the chest')
        const chest = await client.openBlock({ x: 2, y: y + 1, z: 0 }, 'container')
        await Promise.all([inventory.equip('iron_helmet'), inventory.toss('stick', 2)])
        assert.deepEqual([inventory.at(own(player.selected))?.name, inventory.count('stick'), client.state.screen.window], ['iron_helmet', 5, chest.window])
        await assert.rejects(inventory.equip('iron_helmet', 'head'), /Close the screen/)
        await chest.close()
        await assert.rejects(chest.move(own(0), own(1)), /is closed/)
        await Promise.all([inventory.equip('iron_helmet', 'head'), inventory.toss('stick', 1)])
        assert.deepEqual([inventory.at({ container: 'armor', slot: 0 })?.name, inventory.count('stick')], ['iron_helmet', 4])
        command(`setblock 2 ${y + 1} 0 air`, 'kill @e[type=item]')
      })
      await t.test('eats', async () => {
        await has('golden_apple', 2)
        await inventory.equip('golden_apple')
        await interaction.consume()
        assert.equal(inventory.count('golden_apple'), 1)
      })
      await t.test('digs as long as it takes', async () => {
        await has('iron_pickaxe', 1)
        await inventory.equip('iron_pickaxe')
        command(`setblock 2 ${y + 1} 0 stone`)
        await client.until(() => name(2, 1, 0) === 'stone' && player.onGround, 'the stone')
        const at = { x: 2, y: y + 1, z: 0 }
        assert.deepEqual([world.canDig(at), world.digTime(at)], [true, 8])
        await world.dig(at)
        assert.equal(name(2, 1, 0), 'air')
      })
      await t.test('lets go of a block when it is cancelled, and digs the next one', async () => {
        const [obsidian, dirt] = [{ x: 2, y: y + 1, z: 0 }, { x: 2, y: y + 1, z: 1 }], stops = new AbortController()
        command(`setblock 2 ${y + 1} 0 obsidian`, `setblock 2 ${y + 1} 1 dirt`)
        await client.until(() => name(2, 1, 0) === 'obsidian' && name(2, 1, 1) === 'dirt', 'the blocks')
        const cancelled = assert.rejects(world.dig(obsidian, { signal: stops.signal }), { code: 'cancelled' }), next = world.dig(dirt)
        await client.wait(10)
        stops.abort()
        await cancelled
        await next
        assert.deepEqual([name(2, 1, 0), name(2, 1, 1)], ['obsidian', 'air'])
        await assert.rejects(world.dig(obsidian, { ticks: 5 }), { code: 'timeout' })
        command(`setblock 2 ${y + 1} 0 air`)
        await client.until(() => name(2, 1, 0) === 'air', 'the air')
      })
      await t.test('whispers', async () => {
        await client.chat.whisper(PLAYER, 'hello')
        await assert.rejects(client.chat.whisper('Nobody', 'hello'))
      })
      await t.test('fishes', async () => {
        await has('fishing_rod', 1)
        await inventory.equip('fishing_rod')
        command(`enchant ${PLAYER} lure 3`)
        await client.wait(10)
        Object.assign(input.camera, { pitch: 20, yaw: 0 })
        await client.wait(5)
        const caught = await interaction.fish()
        assert.ok(caught, 'it got away')
        // with what the player picks up the server says which slot is selected, and may undo an equip that crosses it
        await client.until(() => inventory.count(caught.name) > 0, 'the catch', { ticks: 200 })
      })
      await t.test('sleeps', async () => {
        await has('bed', 1)
        await inventory.equip('bed')
        command('time set 14000')
        await client.wait(20)
        interaction.clickBlock({ x: 1, y, z: 0 })
        await client.until(() => name(1, 1, 0) === 'bed', 'the bed')
        interaction.select(8)
        await interaction.sleep({ x: 1, y: y + 1, z: 0 })
        assert.equal(status.isSleeping, true)
        await client.wait(10)
        interaction.wake()
        await client.until(() => !player.asleep, 'the server to wake the player')
        assert.equal(status.isSleeping, false)
      })
      assert.deepEqual(client.problems, [])
      client.disconnect()
    } finally { await server.stop() }
  })
})
