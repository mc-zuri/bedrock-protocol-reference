// Every screen on a real server of every version:
//   BEDROCK_SERVERS=<folder> npm run test:e2e        VERSION=1.26.70 for one of them, SHARD=1/4 for a part of them,
//   ONLY=anvil for some of the tests
import assert from 'node:assert/strict'
import { suite, test, type TestContext } from 'node:test'
import { customName } from '../../src/actions/result.ts'
import { Client } from '../../src/client/client.ts'
import type { Item } from '../../src/protocol/items.ts'
import { compoundsIn } from '../../src/protocol/nbt.ts'
import type { Vec3 } from '../../src/protocol/packets.ts'
import { VERSIONS } from '../../src/protocol/versions.ts'
import type { ScreenKind } from '../../src/screens/index.ts'
import { CURSOR, OFFHAND, own, type Place } from '../../src/state/inventory.ts'
import { installed, startServer, type Server } from '../support/server.ts'

const PLAYER = 'Tester'
const { SHARD = '1/1', ONLY = '' } = process.env
const [shard = 1, shards = 1] = SHARD.split('/').map(Number)
const servers = installed(VERSIONS, 24000).filter((_, i) => i % shards === shard - 1)

/** The player stands on a stone floor with the blocks around. */
const FLOOR = 99
const block = (name: string): Vec3 => {
  const i = BLOCKS.indexOf(name)
  return i < 14 ? { x: i % 7 - 3, y: FLOOR + 1, z: i < 7 ? 2 : -2 } : { x: -3, y: FLOOR + 1, z: 0 }
}
const BLOCKS = ['crafting_table', 'chest', 'barrel', 'undyed_shulker_box', 'furnace', 'blast_furnace', 'smoker', 'brewing_stand', 'anvil', 'enchanting_table', 'grindstone', 'loom', 'smithing_table', 'stonecutter_block', 'cartography_table']
const BEACON = { x: 4, y: FLOOR + 1, z: 0 }

class World {
  readonly server: Server
  readonly client: Client

  constructor (server: Server, client: Client) {
    this.server = server
    this.client = client
  }

  async build (): Promise<void> {
    const { client, server } = this
    for (const rule of ['domobspawning false', 'dodaylightcycle false']) server.command(`gamerule ${rule}`)
    server.command(`tp ${PLAYER} 0.5 ${FLOOR + 1} 0.5`)
    await client.until(() => Math.abs(client.state.player.position.y - FLOOR - 2.62) < 0.1, 'the teleport')
    await client.wait(30) // the chunks
    server.command(`fill -5 ${FLOOR} -5 6 ${FLOOR} 5 stone`)
    server.command(`tp ${PLAYER} 0.5 ${FLOOR + 1} 0.5`)
    for (const name of BLOCKS) { const { x, y, z } = block(name); server.command(`setblock ${x} ${y} ${z} ${name}`) }
    server.command(`fill 3 ${FLOOR} -1 5 ${FLOOR} 1 iron_block`)
    server.command(`setblock ${BEACON.x} ${BEACON.y} ${BEACON.z} beacon`)
    server.command(`xp 100L ${PLAYER}`)
    await client.wait(20)
    server.command(`clear ${PLAYER}`)
    await this.give('stick')
    this.countedTwice = await this.countOnServer('stick')
    assert.ok(this.countedTwice === 1 || this.countedTwice === 2, `one stick is counted as ${this.countedTwice}`)
  }

  /** 2 for a server (1.21.42) whose `clear` counts each item twice: found with one stick. */
  private countedTwice = 1

  async empty (): Promise<void> {
    const { client, server } = this
    await client.closeScreen()
    server.command('kill @e[type=item]') // or the player picks up what an earlier test has dropped
    server.command(`clear ${PLAYER}`)
    await client.until(() => client.inventory.items().length === 0, 'an empty inventory')
  }

  /** The first of the names that the version has: names have changed over time. */
  name (...names: string[]): string {
    const name = names.find(n => this.client.state.globals.items.has(n))
    assert.ok(name, `none of ${names.join(', ')}`)
    return name
  }

  async give (name: string, count = 1, metadata = 0): Promise<void> {
    const { client, server } = this
    const before = client.inventory.count(name)
    server.command(`give ${PLAYER} ${name} ${count} ${metadata}`)
    await client.until(() => client.inventory.count(name) === before + count, `${count} ${name}`)
  }

  /** Opens one of the blocks around the player. */
  open<Kind extends ScreenKind> (name: string, kind: Kind) { return this.client.openBlock(block(name), kind) }
  at (place: Place): Item { const item = this.client.inventory.at(place); assert.ok(item, `nothing in ${place.container} ${place.slot}`); return item }

  /** What the server has in the player's slots: its answer to a request may not say all of it. */
  async check (expected: Record<string, number>): Promise<void> {
    await this.client.closeScreen()
    const names = new Set([...this.client.inventory.items().map(({ item }) => item.name), ...Object.keys(expected)])
    assert.deepEqual(Object.fromEntries([...names].map(name => [name, this.client.inventory.count(name)])), expected)
    for (const [name, count] of Object.entries(expected)) {
      assert.equal(await this.countOnServer(name) / this.countedTwice, count, name)
    }
  }

  private async countOnServer (name: string): Promise<number> {
    const answer = this.server.line(/ has \d+ items? that match|no items to remove/, 5000)
    this.server.command(`clear ${PLAYER} ${name} -1 0`) // only counts them
    return Number(/ has (\d+) items?/.exec(await answer)?.[1] ?? 0)
  }
}

const tests: Record<string, (world: World) => Promise<void>> = {
  async 'inventory: split, merge, swap, drop' (w) {
    const { client } = w
    await w.give('stick', 10)
    await w.give('diamond', 3)
    const screen = await client.openInventory()
    await screen.move(own(0), CURSOR, 4)
    await screen.move(CURSOR, own(20), 3)
    await screen.move(CURSOR, own(0))
    await screen.swap(own(1), own(20))
    await screen.drop(own(0), 2)
    assert.deepEqual([w.at(own(0)).count, w.at(own(1)).name, w.at(own(20)).name], [5, 'stick', 'diamond'])
    await w.check({ stick: 8, diamond: 3 })
  },
  async 'inventory: pick up what was dropped' (w) {
    const { client } = w
    await w.give('stick', 3)
    const screen = await client.openInventory()
    await screen.drop(own(0))
    await client.until(() => client.inventory.count('stick') === 3, 'the sticks from the ground')
    await screen.move(client.inventory.require('stick', 3).place, own(30), 2) // needs their new stack id
    await w.check({ stick: 3 })
  },
  async 'inventory: armor and offhand' (w) {
    const { client } = w
    await w.give('iron_helmet')
    await w.give('shield')
    const screen = await client.openInventory()
    await screen.put('iron_helmet', { container: 'armor', slot: 0 })
    await screen.put('shield', OFFHAND)
    assert.equal(client.inventory.at({ container: 'armor', slot: 0 })?.name, 'iron_helmet')
    assert.equal(client.inventory.at(OFFHAND)?.name, 'shield')
    await screen.take(OFFHAND)
    await screen.take({ container: 'armor', slot: 0 })
    await w.check({ iron_helmet: 1, shield: 1 })
  },
  async 'crafting: recipe book in the inventory' (w) {
    const planks = w.name('oak_planks', 'planks')
    await w.give(planks, 8)
    const screen = await w.client.openInventory()
    await screen.craft('stick', { times: 3 })
    await w.check({ [planks]: 2, stick: 12 })
  },
  async 'crafting: 2 by 2 grid' (w) {
    const planks = w.name('oak_planks', 'planks')
    await w.give(planks, 9)
    const screen = await w.client.openInventory()
    await screen.craft('crafting_table', { grid: true, times: 2 })
    await w.check({ [planks]: 1, crafting_table: 2 })
  },
  async 'crafting: table, with a shield' (w) {
    const planks = w.name('oak_planks', 'planks')
    await w.give(planks, 12)
    await w.give('iron_ingot', 2)
    const screen = await w.open('crafting_table', 'crafting_table')
    await screen.craft('shield')
    await screen.craft('shield', { grid: true })
    await w.check({ shield: 2 })
  },
  async 'crafting: a recipe that leaves items behind' (w) {
    await w.give('honey_bottle', 4)
    const screen = await w.client.openInventory()
    await screen.craft('honey_block')
    await w.check({ honey_block: 1, glass_bottle: 4 })
  },
  async 'crafting: a dyed shulker box keeps its name, in the grid and from the recipe book' (w) {
    const { client } = w
    const recipe = client.state.globals.recipes.find(({ kind, results }) => kind === 'shulker_box' && results[0]?.name.endsWith('shulker_box'))
    assert.ok(recipe)
    for (const grid of [true, false]) {
      await w.empty()
      for (const ingredient of recipe.ingredients) if (ingredient.type === 'item') await w.give(ingredient.name, 1, ingredient.metadata)
      const anvil = await w.open('anvil', 'anvil')
      await anvil.combine({ item: ({ name }) => name.endsWith('shulker_box'), name: 'Mine' })
      const craftingtable = await w.open('crafting_table', 'crafting_table')
      await craftingtable.craft(recipe, { grid })
      const [box, ...others] = client.inventory.items()
      assert.deepEqual([box?.item.name, box && customName(box.item), others.length], [recipe.results[0]?.name, 'Mine', 0])
      await craftingtable.act('move', { from: box!.place, to: own(20) }) // the server knows it by the same id
    }
  },
  async 'crafting: a cake, in the grid and from the recipe book' (w) {
    for (const grid of [true, false]) {
      await w.empty()
      for (let i = 0; i < 3; i++) await w.give('milk_bucket')
      await w.give('sugar', 2)
      await w.give('egg')
      await w.give('wheat', 3)
      const screen = await w.open('crafting_table', 'crafting_table')
      await screen.craft('cake', { grid })
      await w.check({ cake: 1, bucket: 3 })
    }
  },
  async 'crafting: a full inventory' (w) {
    const { client } = w
    await w.give('honey_bottle', 4)
    await w.give('stone', 35 * 64)
    const screen = await w.open('crafting_table', 'crafting_table')
    await screen.craft('honey_block', { grid: true })
    // the block has the slot of the bottles, and the empty ones only have room in the grid
    assert.equal(client.inventory.count('honey_block'), 1)
    assert.deepEqual([w.at({ container: 'crafting_input', slot: 32 })].map(i => [i.name, i.count]), [['glass_bottle', 4]])
    await w.check({ honey_block: 1, stone: 35 * 64, glass_bottle: 0 }) // closing drops them
  },
  async 'closing gives back what is on the cursor and in the slots' (w) {
    const { client } = w
    await w.give('diamond', 5)
    await w.give('iron_sword')
    const screen = await w.open('anvil', 'anvil')
    await screen.put('iron_sword', screen.slots.input)
    await screen.put('diamond', screen.slots.material, 2)
    await screen.move(client.inventory.require('diamond', 3).place, CURSOR, 1)
    await w.check({ diamond: 5, iron_sword: 1 })
  },
  async 'chest, barrel and shulker box' (w) {
    const { client } = w
    await w.give('diamond', 5)
    for (const [name, container] of [['chest', 'container'], ['barrel', 'barrel'], ['undyed_shulker_box', 'shulker']] as const) {
      const screen = await w.open(name, 'container')
      assert.deepEqual(screen.slot(13), { container, slot: 13 })
      await screen.put('diamond', screen.slot(13), 2)
      const again = await w.open(name, 'container')
      assert.equal(client.inventory.at({ container, slot: 13 })?.count, 2, name)
      await again.take({ container, slot: 13 })
    }
    await w.check({ diamond: 5 })
  },
  async 'chest: deposit and withdraw' (w) {
    await w.give('diamond', 40)
    await w.give('stick', 64)
    await w.give('stick', 36)
    const chest = await w.open('chest', 'container')
    assert.deepEqual([await chest.deposit('stick', 70), await chest.deposit('diamond'), await chest.withdraw('stick', 20)], [70, 40, 20])
    const again = await w.open('chest', 'container'), count = (name: string) => again.items(name).reduce((sum, { item }) => sum + item.count, 0)
    assert.deepEqual([count('stick'), count('diamond')], [50, 40])
    await assert.rejects(again.withdraw('stick', 51), { code: 'not_possible' })
    assert.deepEqual([await again.withdraw('stick'), await again.withdraw(/diamond/), again.items()], [50, 40, []])
    await w.check({ stick: 100, diamond: 40 })
  },
  async 'chest minecart' (w) {
    const { client, server } = w
    await w.give('diamond', 5)
    server.command(`summon chest_minecart 0.5 ${FLOOR + 1} 3.5`)
    const [id] = await client.until(() => [...client.state.entities].find(([, e]) => e.type === 'chest_minecart'), 'the minecart')
    const screen = await client.openEntity(id, 'container')
    await screen.put('diamond', screen.slot(4), 3)
    await screen.close()
    const again = await client.openEntity(id, 'container')
    assert.equal(client.inventory.at({ container: 'container', slot: 4 })?.count, 3)
    await again.take({ container: 'container', slot: 4 })
    await w.check({ diamond: 5 })
    server.command('kill @e[type=chest_minecart]')
  },
  async 'furnace, blast furnace and smoker' (w) {
    await w.give('coal', 3)
    await w.give('sand', 1)
    await w.give('iron_ore', 1)
    const beef = w.name('beef')
    await w.give(beef, 1)
    const furnace = await w.open('furnace', 'furnace')
    await furnace.smelt({ item: 'sand', fuel: 'coal' })
    const blastfurnace = await w.open('blast_furnace', 'furnace')
    await blastfurnace.smelt({ item: 'iron_ore', fuel: 'coal' })
    const smoker = await w.open('smoker', 'furnace')
    await smoker.smelt({ item: beef, fuel: 'coal' })
    await w.check({ glass: 1, iron_ingot: 1, cooked_beef: 1 })
  },
  async 'brewing stand' (w) {
    await w.give('potion', 1)
    await w.give('potion', 1)
    await w.give('nether_wart', 1)
    await w.give('blaze_powder', 1)
    const screen = await w.open('brewing_stand', 'brewing_stand')
    const potions = await screen.brew({ ingredient: 'nether_wart', bottle: 'potion', bottles: 2 })
    assert.deepEqual(potions.map(({ item }) => item.metadata), [4, 4]) // awkward
    await w.check({ potion: 2 })
  },
  async 'anvil: rename, and repair' (w) {
    await w.give('iron_sword', 1, 200)
    await w.give('iron_ingot', 3)
    const screen = await w.open('anvil', 'anvil')
    await screen.combine({ item: 'iron_sword', name: 'Excalibur' })
    const made = await screen.combine({ item: 'iron_sword', material: 'iron_ingot', count: 2 })
    assert.ok(made.item)
    await w.check({ iron_sword: 1, iron_ingot: 1 })
  },
  async 'enchanting table, and grindstone' (w) {
    const lapis = w.client.state.globals.items.has('lapis_lazuli') ? ['lapis_lazuli', 0] as const : ['dye', 4] as const
    await w.give('iron_sword')
    await w.give(lapis[0], 3, lapis[1])
    const enchantingtable = await w.open('enchanting_table', 'enchanting_table')
    const made = await enchantingtable.enchant({ item: 'iron_sword' })
    assert.ok(compoundsIn(made.item.nbt?.value['ench']).length > 0)
    const grindstone = await w.open('grindstone', 'grindstone')
    await grindstone.grind({ item: 'iron_sword' })
    await w.check({ iron_sword: 1, [lapis[0]]: 2 })
  },
  async 'grindstone: two items' (w) {
    await w.give('iron_sword', 1, 200)
    await w.give('iron_sword', 1, 190)
    const screen = await w.open('grindstone', 'grindstone')
    await screen.grind({ item: 'iron_sword', additional: 'iron_sword' })
    await w.check({ iron_sword: 1 })
  },
  async loom (w) {
    const dye = w.client.state.globals.items.has('red_dye') ? ['red_dye', 0] as const : ['dye', 1] as const
    await w.give('banner', 1, 15)
    await w.give(dye[0], 2, dye[1])
    const screen = await w.open('loom', 'loom')
    await screen.weave({ banner: 'banner', dye: dye[0], pattern: 'bo' })
    const made = await screen.weave({ banner: 'banner', dye: dye[0], pattern: 'cr' })
    assert.equal(compoundsIn(made.item.nbt?.value['Patterns']).length, 2)
    await w.check({ banner: 1 })
  },
  async 'smithing table' (w) {
    const template = w.client.state.globals.items.has('netherite_upgrade_smithing_template') && w.client.state.globals.version.protocol >= 589 ? 'netherite_upgrade_smithing_template' : undefined
    await w.give('diamond_sword')
    await w.give('netherite_ingot')
    if (template) await w.give(template)
    const screen = await w.open('smithing_table', 'smithing_table')
    await screen.smith({ item: 'diamond_sword', material: 'netherite_ingot', template })
    await w.check({ netherite_sword: 1 })
  },
  async stonecutter (w) {
    await w.give('cobblestone', 5)
    const screen = await w.open('stonecutter_block', 'stonecutter')
    await screen.cut({ item: 'cobblestone', result: 'cobblestone_wall', times: 3 })
    await w.check({ cobblestone: 2, cobblestone_wall: 3 })
  },
  async 'cartography table' (w) {
    await w.give('paper', 2)
    const screen = await w.open('cartography_table', 'cartography_table')
    const map = w.name('empty_map', 'emptymap')
    await screen.draw({ item: 'paper' })
    await w.check({ paper: 1, [map]: 1 })
  },
  async beacon (w) {
    await w.give('iron_ingot', 2)
    const screen = await w.client.openBlock(BEACON, 'beacon')
    await screen.pay({ payment: 'iron_ingot', primary: 1 })
    await w.check({ iron_ingot: 1 })
  },
  async 'trading' (w) {
    const { client, server } = w
    server.command(`summon wandering_trader 0.5 ${FLOOR + 1} 3.5`)
    const [id] = await client.until(() => [...client.state.entities].find(([, e]) => e.type === 'wandering_trader'), 'the trader')
    await w.give('emerald', 64)
    const screen = await client.openEntity(id, 'trading'), { offers } = screen
    const offer = offers.findIndex(({ buy }) => buy.length === 1 && buy[0]?.name === 'emerald')
    const made = await screen.buy({ offer })
    assert.equal(made.item.name, offers[offer]?.sell.name)
    server.command('kill @e[type=wandering_trader]')
  },
  async 'creative inventory' (w) {
    const { client, server } = w
    server.command(`gamemode creative ${PLAYER}`)
    await client.wait(10)
    const screen = await client.openInventory()
    await screen.takeCreative('shield')
    await screen.takeCreative('diamond', 64)
    await screen.act('destroy', { from: client.inventory.require('diamond').place, count: 4 })
    await w.check({ shield: 1, diamond: 60 })
    server.command(`gamemode survival ${PLAYER}`)
    await client.wait(6)
  }
}

suite('real servers', { concurrency: 1, skip: servers.length ? false : 'set BEDROCK_SERVERS to the folder of the servers' }, () => {
  for (const { build, version, port } of servers) {
    test(`${version} (server ${build})`, { timeout: 240_000 }, async (t: TestContext) => {
      const nethernet = version.localeCompare('1.26.60', 'en', { numeric: true }) >= 0
      const server = await startServer(build, port, nethernet ? 'nethernet' : 'raknet')
      t.after(() => server.stop())
      const client = await Client.connect({
        host: '127.0.0.1', port, version, username: PLAYER, ...(nethernet ? { transport: 'nethernet', nethernet: { signalling: 'http', onServerKey: () => true } } : { transport: 'raknet' })
      })
      t.after(() => client.disconnect())
      const world = new World(server, client)
      await world.build()
      for (const [name, run] of Object.entries(tests).filter(([name]) => new RegExp(ONLY).test(name))) {
        await t.test(name, { timeout: 60_000, skip: client.closed && 'the connection is lost' }, async () => { await world.empty(); await run(world) })
      }
      await t.test('every packet of the server was read', () => assert.deepEqual(client.problems.map(e => e.message), []))
    })
  }
})
