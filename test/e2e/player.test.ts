// What a player does on a real server of every version: equips, eats, throws away, digs, whispers, fishes and sleeps.
//   BEDROCK_SERVERS=<folder> npm run test:e2e        VERSION=1.26.70 for one of them, SHARD=1/4 for a part of them
import assert from 'node:assert/strict'
import { suite, test } from 'node:test'
import { Client } from '../../src/client/client.ts'
import { connect } from '../../src/client/connection.ts'
import { BedrockPhysicsEngine } from '../../src/physics/bedrock.ts'
import { schemaOf } from '../../src/protocol/schema.ts'
import { VERSIONS } from '../../src/protocol/versions.ts'
import { own } from '../../src/state/inventory.ts'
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
      const { inventory, player, world, state } = client, y = schemaOf(version).protocol >= 475 ? -50 : 14
      const command = (...lines: string[]) => { for (const line of lines) server.command(line) }
      const name = (x: number, up: number, z: number) => world.blockAt({ x, y: y + up, z })?.name
      const has = async (item: string, count: number) => {
        command(`give ${PLAYER} ${item} ${count}`)
        await client.until(() => inventory.count(item) === count, item, { ticks: 200 })
      }
      command('gamerule domobspawning false', 'gamerule dodaylightcycle false', `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
      await client.until(() => Math.abs(state.player.position.x - 0.5) < 0.1 && name(0, 0, 0) !== undefined, 'the teleport', { ticks: 400 })
      await client.wait(20)
      command(`fill -6 ${y - 3} -6 6 ${y} 12 stone`, `fill -3 ${y - 2} 3 3 ${y} 10 water`, `fill -6 ${y + 1} -6 6 ${y + 5} 12 air`, `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
      await client.until(() => name(0, 0, 0) === 'stone' && name(0, 0, 5) === 'water', 'the pool', { ticks: 200 })

      await t.test('goes around a wall, through the water, up and back, and the server has the player there', async () => {
        /** Goes there, and gives where it is then: the server says the same. */
        const go = async (x: number, up: number, z: number, range = 0) => {
          await player.goto({ x, y: y + up, z }, { range })
          const { position } = player, said = server.line(/Found |No targets matched/, 5000)
          command(`testfor @a[x=${position.x.toFixed(2)},y=${position.y.toFixed(2)},z=${position.z.toFixed(2)},r=1]`)
          assert.match(await said, /Found/)
          return position
        }
        command(`fill -6 ${y + 1} 2 5 ${y + 2} 2 stone`, `setblock 0 ${y + 1} 11 stone`, `setblock 0 ${y + 1} 12 stone`, `setblock 0 ${y + 2} 12 stone`)
        try {
          await client.until(() => name(0, 2, 12) === 'stone' && name(5, 2, 2) === 'stone', 'the wall')
          assert.equal((await go(0, 3, 12)).y.toFixed(2), (y + 3).toFixed(2))
          const swims = await go(0, 0, 6, 1)
          assert.ok(Math.hypot(swims.x - 0.5, swims.z - 6.5) < 2 && swims.y < y + 1, JSON.stringify(swims))
          assert.equal((await go(0, 1, 0)).y.toFixed(2), (y + 1).toFixed(2))
          await assert.rejects(player.goto({ x: 0, y: y + 5, z: 0 }), { code: 'not_possible' })
        } finally {
          command(`fill -6 ${y + 1} 2 5 ${y + 2} 2 air`, `fill 0 ${y + 1} 11 0 ${y + 2} 12 air`, `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
          await client.until(() => name(0, 2, 12) === 'air' && name(5, 2, 2) === 'air', 'the way without them')
          await client.wait(10)
        }
      })
      await t.test('jumps over a gap, drops deep and goes around a cow, when it is to', async () => {
        const at = (x: number, up: number, z: number) => ({ x, y: y + up, z })
        // two ways up there with a gap of two blocks between them, and a cow in the middle of the floor
        command(`fill -5 ${y + 5} -5 -3 ${y + 5} -5 stone`, `fill 0 ${y + 5} -5 4 ${y + 5} -5 stone`, `tp ${PLAYER} -4.5 ${y + 6} -4.5`)
        try {
          await client.until(() => name(4, 5, -5) === 'stone' && Math.abs(player.position.y - y - 6) < 0.1 && state.player.onGround, 'the way up there', { ticks: 200 })
          await client.wait(10)
          await assert.rejects(player.goto(at(4, 6, -5)), { code: 'not_possible' })
          await player.goto(at(4, 6, -5), { jumpGaps: true })
          assert.equal(player.position.y.toFixed(2), (y + 6).toFixed(2))
          await assert.rejects(player.goto(at(4, 1, 0)), { code: 'not_possible' })
          await player.goto(at(4, 1, 0), { maxDrop: 5 })
          command(`effect ${PLAYER} instant_health 1 10 true`, `summon cow 0.5 ${y + 1} 0.5`)
          await client.until(() => client.entities.near('cow').length > 0, 'the cow')
          // it stays there
          command('effect @e[type=cow] slowness 100 255 true')
          await client.wait(5)
          let closest = Infinity
          const stop = client.input.onTick(() => { closest = Math.min(closest, client.entities.nearest('cow')?.distance ?? Infinity) })
          await player.goto(at(-4, 1, 0), { avoidEntities: true, sprint: false }).finally(stop)
          assert.ok(closest > 0.5, `${closest}`)
        } finally {
          command('kill @e[type=cow]', `fill -5 ${y + 5} -5 4 ${y + 5} -5 air`, `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
          await client.until(() => name(4, 5, -5) === 'air', 'the way without them')
          await client.wait(10)
        }
      })
      await t.test('digs its way out, when it is to', async () => {
        await has('iron_pickaxe', 1)
        command(`fill -3 ${y + 1} -5 3 ${y + 4} 1 stone`, `fill -2 ${y + 1} -4 2 ${y + 3} 0 air`)
        try {
          await client.until(() => name(0, 1, -5) === 'stone' && name(0, 1, -4) === 'air', 'the room')
          await client.wait(10)
          await player.goto({ x: 0, y: y + 1, z: -6 }, { dig: true })
          assert.equal(player.equipment.mainhand?.name, 'iron_pickaxe')
          const { x, z } = player.position, said = server.line(/Found |No targets matched/, 5000)
          command(`testfor @a[x=${x.toFixed(2)},y=${y + 1},z=${z.toFixed(2)},r=1]`)
          assert.match(await said, /Found/)
        } finally {
          command(`fill -3 ${y + 1} -5 3 ${y + 4} 1 air`, `clear ${PLAYER}`, 'kill @e[type=item]', `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
          await client.until(() => name(3, 1, 1) === 'air' && !inventory.items().length, 'the way without it', { ticks: 200 })
          await client.wait(10)
        }
      })
      await t.test('builds a bridge and a pillar, when it is to', async () => {
        const at = (x: number, up: number) => ({ x, y: y + up, z: -5 })
        await has('cobblestone', 16)
        command(`setblock -5 ${y + 5} -5 stone`, `setblock 1 ${y + 5} -5 stone`, `tp ${PLAYER} -4.5 ${y + 6} -4.5`)
        try {
          await client.until(() => name(1, 5, -5) === 'stone' && Math.abs(player.position.y - y - 6) < 0.1 && state.player.onGround, 'the way up there', { ticks: 200 })
          await client.wait(10)
          await assert.rejects(player.goto(at(1, 6)), { code: 'not_possible' })
          await player.goto(at(1, 6), { build: 'cobblestone' })
          assert.deepEqual([-4, -3, -2, -1, 0].map(x => name(x, 5, -5)), Array(5).fill('cobblestone'))
          await player.goto(at(1, 9), { build: /stone/ })
          assert.deepEqual([6, 7, 8].map(up => name(1, up, -5)), Array(3).fill('cobblestone'))
          await client.wait(10)
          assert.deepEqual([inventory.count('cobblestone'), player.position.y.toFixed(2)], [8, (y + 9).toFixed(2)])
        } finally {
          command(`fill -5 ${y + 5} -5 1 ${y + 9} -5 air`, `clear ${PLAYER}`, `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
          await client.until(() => name(1, 5, -5) === 'air' && !inventory.items().length, 'the way without it', { ticks: 200 })
          await client.wait(10)
        }
      })
      await t.test('opens a gate, a door and a trapdoor, when it is to', async () => {
        const out = { x: 0, y: y + 1, z: -6 }, back = { x: 0, y: y + 1, z: -2 }, isOpen = (up = 1) => Boolean(Number(world.blockAt({ x: 0, y: y + up, z: -5 })?.states['open_bit']))
        const states = (known: string, old: string) => client.version.localeCompare('1.19.70', 'en', { numeric: true }) < 0 ? old : `[${known}]`
        /** What is in the way is there, the player is back in the pen, and gets out when it may open it. */
        const through = async (what: string, ...puts: string[]) => {
          command(`fill 0 ${y + 1} -5 0 ${y + 2} -5 air`, ...puts)
          await client.until(() => [1, 2].some(up => name(0, up, -5)?.endsWith(what)), `the ${what}`)
          await client.wait(10)
          await assert.rejects(player.goto(out), { code: 'not_possible' }, what)
          await player.goto(out, { openDoors: true })
          await player.goto(back)
          await client.wait(5)
        }
        command(`fill -3 ${y + 1} -5 3 ${y + 2} 1 cobblestone_wall`, `fill -2 ${y + 1} -4 2 ${y + 2} 0 air`)
        try {
          await client.until(() => name(1, 1, -5) === 'cobblestone_wall' && name(0, 1, -4) === 'air', 'the pen')
          await through('fence_gate', `setblock 0 ${y + 1} -5 fence_gate`)
          assert.equal(isOpen(), true)
          const facing = client.version.localeCompare('1.21.50', 'en', { numeric: true }) < 0 ? '"direction"=1' : '"minecraft:cardinal_direction"="west"'
          await through('wooden_door', `setblock 0 ${y + 1} -5 wooden_door ${states(facing, '1')}`)
          assert.equal(isOpen(), true)
          // a flap over the head leaves room, and one before it is in the way
          await through('trapdoor', `setblock 0 ${y + 2} -5 trapdoor ${states('"direction"=2,"open_bit"=true,"upside_down_bit"=true', '14')}`)
          assert.equal(isOpen(2), false)
        } finally {
          command(`fill -3 ${y + 1} -5 3 ${y + 2} 1 air`, 'kill @e[type=item]', `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
          await client.until(() => name(3, 1, 1) === 'air', 'the way without it', { ticks: 200 })
          await client.wait(10)
        }
      })
      await t.test('goes far beyond what the server has sent, and does not stop on the way', async () => {
        const ground = y - 10, to = { x: 230, y: ground, z: 12 }
        command(`tp ${PLAYER} 60.5 ${ground} 0.5`)
        try {
          await client.until(() => Math.abs(player.position.x - 60.5) < 0.1 && state.player.onGround && world.blockAt({ x: 60, y: ground - 1, z: 0 })?.name.startsWith('grass'), 'the ground', { ticks: 400 })
          await client.wait(20)
          const known = world.blockAt(to), parts: boolean[] = []
          let last = player.position.x, halts = 0
          const stops = [
            client.events.on('pathChange', ({ path, isComplete }) => { if (path.length) parts.push(isComplete) }),
            client.input.onTick(() => { const { x } = player.position; if (x > 66 && x < 224 && x - last < 0.02) halts++; last = x })
          ]
          await player.goto(to)
          for (const stop of stops) stop()
          assert.deepEqual([known, Math.floor(player.position.x), halts], [undefined, 230, 0])
          assert.ok(parts.length > 1 && !parts[0] && parts.at(-1), parts.join(' '))
        } finally {
          command(`tp ${PLAYER} 0.5 ${y + 1} 0.5`)
          await client.until(() => Math.abs(player.position.x - 0.5) < 0.1 && name(0, 0, 0) === 'stone' && state.player.onGround, 'the way back', { ticks: 400 })
          await client.wait(20)
        }
      })
      await t.test('jumps slantwise from block to block', async () => {
        const blocks = [[-5, 5, -5], [-2, 5, -3], [0, 6, 0], [3, 6, -2], [5, 5, -5]] as const
        command(...blocks.map(([x, up, z]) => `setblock ${x} ${y + up} ${z} stone`), `tp ${PLAYER} -4.5 ${y + 6} -4.5`)
        try {
          await client.until(() => name(5, 5, -5) === 'stone' && Math.abs(player.position.y - y - 6) < 0.1 && state.player.onGround, 'the blocks', { ticks: 200 })
          await client.wait(10)
          let lowest = Infinity
          const stop = client.input.onTick(() => { lowest = Math.min(lowest, player.position.y) })
          await player.goto({ x: 5, y: y + 6, z: -5 }, { jumpGaps: true })
          stop()
          assert.ok(lowest > y + 5.9, `${lowest - y}`)
        } finally {
          command(...blocks.map(([x, up, z]) => `setblock ${x} ${y + up} ${z} air`), `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
          await client.until(() => name(5, 5, -5) === 'air' && player.position.y < y + 1.1, 'the way without them', { ticks: 200 })
          await client.wait(10)
        }
      })
      await t.test('drops from a tower into water that it pours, and takes that back', async () => {
        await has('water_bucket', 1)
        command(`fill -5 ${y + 1} -5 -5 ${y + 24} -5 stone`, `tp ${PLAYER} -4.5 ${y + 25} -4.5`)
        try {
          await client.until(() => name(-5, 24, -5) === 'stone' && Math.abs(player.position.y - y - 25) < 0.1 && state.player.onGround, 'the tower', { ticks: 200 })
          await client.wait(10)
          const before = player.health
          await player.goto({ x: 0, y: y + 1, z: -5 }, { pourWater: true })
          await client.wait(10)
          assert.deepEqual([player.health, inventory.count('water_bucket'), world.findBlock('water', { distance: 6 })?.position], [before, 1, undefined])
        } finally {
          command(`fill -5 ${y + 1} -5 -5 ${y + 24} -5 air`, `clear ${PLAYER}`, `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
          await client.until(() => !inventory.items().length && name(-5, 1, -5) === 'air', 'the way without it', { ticks: 200 })
          await client.wait(10)
        }
      })
      await t.test('keeps away from a creeper, and runs from one that blows up', async () => {
        const nearest = () => client.entities.nearest('creeper')?.distance ?? Infinity
        command('gamerule mobgriefing false', 'difficulty easy', `effect ${PLAYER} instant_health 1 10 true`, `fill -1 ${y + 1} -2 1 ${y + 2} 0 fence`, `fill 0 ${y + 1} -1 0 ${y + 2} -1 air`, `tp ${PLAYER} -4.5 ${y + 1} -0.5`)
        try {
          await client.until(() => player.position.x < -4 && Boolean(name(1, 1, 0)?.includes('fence')), 'the cage')
          command(`summon creeper 0.5 ${y + 1} -0.5`)
          await client.until(() => nearest() < 6, 'the creeper')
          let closest = Infinity
          const stop = client.input.onTick(() => { closest = Math.min(closest, nearest()) })
          await player.goto({ x: 5, y: y + 1, z: -1 }, { avoidMobs: true })
          stop()
          assert.ok(closest > 3.2, `${closest} blocks`)
          const before = player.health, at = Number(state.player.tick), age = client.version.localeCompare('1.19.80', 'en', { numeric: true }) < 0 ? '' : '0 0 '
          command('kill @e[type=creeper]', `fill -1 ${y + 1} -2 1 ${y + 2} 0 air`)
          await client.until(() => nearest() === Infinity && name(1, 1, 0) === 'air', 'nothing on the way')
          const going = player.goto({ x: -5, y: y + 1, z: -1 }, { avoidMobs: true })
          command(`summon creeper 0.5 ${y + 1} -0.5 ${age}minecraft:start_exploding_forced`)
          await going
          assert.deepEqual([player.health, nearest()], [before, Infinity])
          assert.ok(Number(state.player.tick) - at > 40, 'it has waited')
        } finally {
          command('kill @e[type=creeper]', 'difficulty peaceful', `fill -1 ${y + 1} -2 1 ${y + 2} 0 air`, 'kill @e[type=item]', `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
          await client.until(() => name(1, 1, 0) === 'air', 'the way without it', { ticks: 200 })
          await client.wait(10)
        }
      })
      await t.test('follows a cow until it is gone', async () => {
        const nearest = () => client.entities.nearest('cow'), late: string[] = []
        command(`summon cow -3.5 ${y + 1} 0.5`)
        await client.until(() => nearest() !== undefined, 'the cow')
        // the server moves it, and the player comes after it
        const going = player.follow(nearest()!.id, { signal: AbortSignal.timeout(60_000) })
        for (const [x, z] of [[4.5, -4.5], [4.5, 0.5], [-4.5, -4.5]] as const) {
          command(`tp @e[type=cow] ${x} ${y + 1} ${z}`)
          await client.wait(8)
          await client.until(() => (nearest()?.distance ?? Infinity) < 3.6, 'the player beside the cow', { ticks: 160 }).catch(() => { late.push(`${x} ${z}: ${nearest()?.distance}`) })
        }
        command('kill @e[type=cow]')
        await going
        assert.deepEqual(late, [])
        command('kill @e[type=item]', `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
        await client.wait(20)
        command(`clear ${PLAYER}`)
        await client.until(() => !inventory.items().length, 'empty hands')
      })
      await t.test('crosses water in a boat, when it may', async () => {
        const over = { x: 0, y: y + 1, z: -20 }, boats = () => client.entities.near('boat').length
        command(`fill -6 ${y - 3} -22 6 ${y} -7 stone`, `fill -5 ${y - 1} -17 5 ${y} -7 water`)
        await has('oak_boat', 1)
        try {
          await client.until(() => name(5, 0, -7) === 'water' && name(-5, 0, -17) === 'water' && name(0, 0, -20) === 'stone', 'the lake')
          await client.wait(10)
          let rides = 0
          const stop = client.input.onTick(() => { if (state.player.riding) rides++ })
          await player.goto(over, { boats: true }).finally(stop)
          assert.deepEqual([rides > 20, state.player.riding, boats(), inventory.count('oak_boat')], [true, undefined, 1, 0])
          // and back, in the one that is there
          await player.goto({ x: 0, y: y + 1, z: 0 }, { boats: true })
          assert.equal(boats(), 1)
        } finally {
          command('kill @e[type=boat]', `fill -6 ${y - 3} -22 6 ${y} -7 air`, `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
          await client.until(() => name(0, 0, -20) === 'air' && !state.player.riding && !boats(), 'the land', { ticks: 200 })
          await client.wait(10)
        }
      })
      await t.test('flies over a wall and into the air, when it is to', async () => {
        const there = async () => {
          const { position } = player, said = server.line(/Found |No targets matched/, 5000)
          command(`testfor @a[x=${position.x.toFixed(2)},y=${position.y.toFixed(2)},z=${position.z.toFixed(2)},r=1]`)
          assert.match(await said, /Found/)
        }
        command(`fill -6 ${y + 1} -3 6 ${y + 5} -3 stone`, `gamemode creative ${PLAYER}`)
        try {
          await client.until(() => name(6, 5, -3) === 'stone' && state.player.abilities.mayFly, 'the wall and the wings')
          await client.wait(10)
          await assert.rejects(player.goto({ x: 0, y: y + 1, z: -5 }), { code: 'not_possible' })
          await player.goto({ x: 0, y: y + 1, z: -5 }, { fly: true })
          assert.equal(state.player.abilities.flying, false)
          await there()
          await player.goto({ x: 4, y: y + 9, z: 2 }, { fly: true })
          assert.equal(state.player.abilities.flying, true)
          await client.wait(20)
          assert.ok(Math.abs(player.position.y - y - 9) < 1, `${player.position.y - y}`)
          await there()
          await player.goto({ x: 0, y: y + 1, z: 0 }, { fly: true })
          await there()
        } finally {
          command(`fill -6 ${y + 1} -3 6 ${y + 5} -3 air`, `gamemode survival ${PLAYER}`, `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
          await client.until(() => name(6, 5, -3) === 'air' && !state.player.abilities.mayFly && state.player.onGround, 'the ground', { ticks: 200 })
          await client.wait(10)
        }
      })
      await t.test('glides with an elytra and rockets, when it is to', async () => {
        const over = { x: 0, y: y + 1, z: 60 }, heals = () => { command(`effect ${PLAYER} instant_health 1 10 true`); return client.until(() => player.health === 20, 'the health', { ticks: 200 }) }
        command(`fill -5 ${y} 50 5 ${y} 66 stone`)
        await has('elytra', 1)
        await has('firework_rocket', 5)
        await player.equip('elytra', 'chest')
        try {
          await client.until(() => name(5, 0, 66) === 'stone', 'the other side')
          await client.wait(10)
          await assert.rejects(player.goto(over), { code: 'not_possible' })
          await heals()
          let glides = 0
          const stop = client.input.onTick(() => { if (state.player.flags.gliding) glides++ })
          await player.goto(over, { glide: true }).finally(stop)
          const { position } = player, said = server.line(/Found |No targets matched/, 5000), left = inventory.count('firework_rocket')
          command(`testfor @a[x=${position.x.toFixed(2)},y=${position.y.toFixed(2)},z=${position.z.toFixed(2)},r=1]`)
          assert.match(await said, /Found/)
          assert.ok(glides > 20 && left < 5 && player.health === 20, `${glides} ticks, ${left} rockets, ${player.health} health`)
          // from high up it comes down softly
          command(`fill 0 ${y + 1} 0 0 ${y + 30} 0 stone`)
          await client.until(() => name(0, 30, 0) === 'stone', 'the tower')
          await client.wait(10)
          command(`tp ${PLAYER} 0.5 ${y + 31} 0.5`)
          await client.until(() => player.position.y > y + 30 && state.player.onGround, 'the top of it')
          await client.wait(10)
          await player.goto(over, { glide: true })
          await client.wait(10)
          assert.equal(player.health, 20)
        } finally {
          command(`fill -5 ${y} 50 5 ${y} 66 air`, `fill 0 ${y + 1} 0 0 ${y + 30} 0 air`, `clear ${PLAYER}`, `tp ${PLAYER} 0.5 ${y + 1} 0.5`)
          await client.until(() => name(5, 0, 66) !== 'stone' && inventory.count('firework_rocket') === 0 && state.player.onGround, 'the way without it', { ticks: 200 })
          await client.wait(10)
        }
      })
      await t.test('repairs elytras with Mending', async () => {
        const spare = inventory.items().length
        for (const more of [1, 2]) {
          command(`give ${PLAYER} elytra 1 40`)
          await client.until(() => inventory.count('elytra') === more, 'an elytra', { ticks: 200 })
          await player.equip(item => item.name === 'elytra' && !item.nbt?.value['ench'])
          await client.wait(5)
          command(`enchant ${PLAYER} mending 1`)
          await client.until(() => inventory.items(item => item.nbt?.value['ench'] !== undefined).length === more, 'the enchantment', { ticks: 200 })
        }
        command(`setblock 2 ${y + 1} 0 chest`)
        await client.until(() => name(2, 1, 0) === 'chest', 'the chest')
        command(`replaceitem block 2 ${y + 1} 0 slot.container 0 experience_bottle 40`)
        try {
          await client.wait(20)
          const result = await player.mendElytras({ chest: { x: 2, y: y + 1, z: 0 } }), damage = inventory.items('elytra').concat(player.equipment.chest ? [{ place: own(0), item: player.equipment.chest }] : []).map(({ item }) => item.nbt?.value['Damage'])
          assert.deepEqual([result, damage.map(tag => tag?.value ?? 0), spare], [{ mended: 80, damaged: 0 }, [0, 0], 0])
        } finally {
          command(`setblock 2 ${y + 1} 0 air`, `clear ${PLAYER}`, 'kill @e[type=item]')
          await client.until(() => !inventory.items().length && !player.equipment.chest, 'empty hands', { ticks: 200 })
        }
      })
      await t.test('equips and takes off', async () => {
        await has('iron_helmet', 1)
        await has('shield', 1)
        await has('stick', 10)
        await player.equip('iron_helmet', 'head')
        await player.equip('shield', 'offhand')
        await player.equip('stick')
        assert.deepEqual([player.equipment.head?.name, player.equipment.offhand?.name, player.equipment.mainhand?.name], ['iron_helmet', 'shield', 'stick'])
        await player.unequip('head')
        assert.equal(player.equipment.head, undefined)
      })
      await t.test('throws away', async () => {
        await player.toss('stick', 3)
        assert.equal(inventory.count('stick'), 7)
        command(`kill @e[type=item]`)
      })
      await t.test('equips and throws away with a chest open, two at once', async () => {
        await has('iron_helmet', 1)
        command(`setblock 2 ${y + 1} 0 chest`)
        await client.until(() => name(2, 1, 0) === 'chest', 'the chest')
        const chest = await client.openBlock({ x: 2, y: y + 1, z: 0 }, 'container')
        await Promise.all([player.equip('iron_helmet'), player.toss('stick', 2)])
        assert.deepEqual([player.equipment.mainhand?.name, inventory.count('stick'), client.state.screen.window], ['iron_helmet', 5, chest.window])
        await assert.rejects(player.equip('iron_helmet', 'head'), /Close the screen/)
        await chest.close()
        await assert.rejects(chest.move(own(0), own(1)), /is closed/)
        await Promise.all([player.equip('iron_helmet', 'head'), player.toss('stick', 1)])
        assert.deepEqual([player.equipment.head?.name, inventory.count('stick')], ['iron_helmet', 4])
        command(`setblock 2 ${y + 1} 0 air`, 'kill @e[type=item]')
      })
      await t.test('eats', async () => {
        await has('golden_apple', 2)
        await player.equip('golden_apple')
        await player.consume()
        assert.equal(inventory.count('golden_apple'), 1)
      })
      await t.test('eats by itself when it is hungry', async () => {
        await has('feather', 1)
        await has('bread', 4)
        await player.equip('feather')
        const { selected } = player, stop = player.eatWhenHungry()
        try {
          command('difficulty easy', `effect ${PLAYER} hunger 60 255 true`)
          await client.until(() => inventory.count('bread') < 4, 'the first bread to be eaten', { ticks: 1200 })
          command(`effect ${PLAYER} clear`)
          await client.until(() => (player.food ?? 0) >= 14 && !client.internals.turns.isBusy, 'enough food', { ticks: 400 })
          assert.equal(player.selected, selected)
        } finally {
          stop()
          command('difficulty peaceful', `effect ${PLAYER} clear`, `clear ${PLAYER} bread`, `clear ${PLAYER} feather`)
          await client.until(() => !inventory.count('bread') && !inventory.count('feather'), 'the rest to be gone')
        }
      })
      await t.test('digs as long as it takes', async () => {
        await has('iron_pickaxe', 1)
        await has('iron_shovel', 1)
        command(`setblock 2 ${y + 1} 0 stone`)
        await client.until(() => name(2, 1, 0) === 'stone' && state.player.onGround, 'the stone')
        const at = { x: 2, y: y + 1, z: 0 }
        assert.equal((await player.equipBestTool(at))?.name, 'iron_pickaxe')
        assert.deepEqual([player.canDig(at), player.digTime(at)], [true, 8])
        await player.dig(at)
        assert.equal(name(2, 1, 0), 'air')
      })
      await t.test('lets go of a block when it is cancelled, and digs the next one', async () => {
        const [obsidian, dirt] = [{ x: 2, y: y + 1, z: 0 }, { x: 2, y: y + 1, z: 1 }], stops = new AbortController()
        command(`setblock 2 ${y + 1} 0 obsidian`, `setblock 2 ${y + 1} 1 dirt`)
        await client.until(() => name(2, 1, 0) === 'obsidian' && name(2, 1, 1) === 'dirt', 'the blocks')
        const cancelled = assert.rejects(player.dig(obsidian, { signal: stops.signal }), { code: 'cancelled' }), next = player.dig(dirt)
        await client.wait(10)
        stops.abort()
        await cancelled
        await next
        assert.deepEqual([name(2, 1, 0), name(2, 1, 1)], ['obsidian', 'air'])
        await assert.rejects(player.dig(obsidian, { ticks: 5 }), { code: 'timeout' })
        command(`setblock 2 ${y + 1} 0 air`)
        await client.until(() => name(2, 1, 0) === 'air', 'the air')
      })
      await t.test('whispers', async () => {
        await client.chat.whisper(PLAYER, 'hello')
        await assert.rejects(client.chat.whisper('Nobody', 'hello'))
      })
      await t.test('fishes', async () => {
        await has('fishing_rod', 1)
        await player.equip('fishing_rod')
        command(`enchant ${PLAYER} lure 3`)
        await client.wait(10)
        Object.assign(state.input.camera, { pitch: 20, yaw: 0 })
        await client.wait(5)
        const caught = await player.fish()
        assert.ok(caught, 'it got away')
        // with what the player picks up the server says which slot is selected, and may undo an equip that crosses it
        await client.until(() => inventory.count(caught.name) > 0, 'the catch', { ticks: 200 })
      })
      await t.test('sleeps', async () => {
        await has('bed', 1)
        await player.equip('bed')
        command('time set 14000')
        await client.wait(20)
        player.clickBlock({ x: 1, y, z: 0 })
        await client.until(() => name(1, 1, 0) === 'bed', 'the bed')
        player.select(8)
        const events: string[] = [], stops = (['sleep', 'wake'] as const).map(event => client.events.on(event, () => events.push(event)))
        await player.sleep({ x: 1, y: y + 1, z: 0 })
        assert.equal(player.isSleeping, true)
        await client.wait(10)
        player.wake()
        await client.until(() => !state.player.asleep, 'the server to wake the player')
        assert.equal(player.isSleeping, false)
        assert.deepEqual(events, ['sleep', 'wake'])
        for (const stop of stops) stop()
      })
      assert.deepEqual(client.problems, [])
      client.disconnect()
    } finally { await server.stop() }
  })
})
