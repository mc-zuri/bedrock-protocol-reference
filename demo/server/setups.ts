// What a player can begin with on a dedicated server, and get again while it plays: all with commands of its console.
import { ActionError, type Client, type EquipmentSlot } from '../../src/index.ts'
import { compoundsIn } from '../../src/protocol/nbt.ts'
import { GAME_MODES, SETUPS, type GameMode, type Setup, type TaskResult } from '../shared/messages.ts'

type Enchantments = Record<string, number>
const LASTS = { unbreaking: 3, mending: 1 }
/** An enchantment goes on what is in the hand: then it is put on. */
export const WORN: Array<{ item: string, to: EquipmentSlot, enchantments: Enchantments }> = [
  { item: 'netherite_helmet', to: 'head', enchantments: { protection: 4, respiration: 3, aqua_affinity: 1, ...LASTS } },
  { item: 'netherite_chestplate', to: 'chest', enchantments: { protection: 4, ...LASTS } },
  { item: 'netherite_leggings', to: 'legs', enchantments: { protection: 4, ...LASTS } },
  { item: 'netherite_boots', to: 'feet', enchantments: { protection: 4, feather_falling: 4, depth_strider: 3, ...LASTS } }
]
/** In the hotbar, from its first slot on. */
export const HELD: Array<{ item: string, enchantments: Enchantments }> = [
  { item: 'netherite_pickaxe', enchantments: { efficiency: 5, fortune: 3, ...LASTS } },
  { item: 'netherite_axe', enchantments: { efficiency: 5, ...LASTS } },
  { item: 'netherite_shovel', enchantments: { efficiency: 5, ...LASTS } },
  { item: 'netherite_sword', enchantments: { sharpness: 5, looting: 3, ...LASTS } },
  { item: 'bow', enchantments: { power: 5, infinity: 1 } }
]
/** Beside them, and then in the inventory. */
export const MORE: Array<[item: string, count: number]> = [
  ['cobblestone', 64], ['oak_boat', 1], ['water_bucket', 1], ['golden_carrot', 64],
  ['arrow', 64], ['torch', 64], ['dirt', 64], ['ender_pearl', 16], ['saddle', 1], ['carrot_on_a_stick', 1], ['wheat', 64], ['lead', 8],
  ['flint_and_steel', 1], ['shield', 1], ['bucket', 1], ['shears', 1], ['fishing_rod', 1], ['bone_meal', 64], ['oak_sapling', 16], ['iron_ingot', 64], ['lapis_lazuli', 64], ['emerald', 64], ['coal', 64]
]
/** Around the player: what opens a screen or moves, by how far east and south it is. */
export const BLOCKS: Array<[block: string, east: number, south: number]> = [
  ['crafting_table', -3, 4], ['furnace', -2, 4], ['chest', -1, 4], ['anvil', 0, 4], ['enchanting_table', 1, 4], ['stonecutter_block', 2, 4], ['smithing_table', 3, 4], ['lever', 4, 4],
  ['brewing_stand', -4, 4], ['loom', -5, 4], ['grindstone', 5, 4]
]
/** To ride, milk, shear and trade with. */
export const ANIMALS: Array<[type: string, east: number, south: number]> = [
  ['boat', -4, -3], ['minecart', -2, -3], ['horse', 1, -6], ['pig', 4, -6], ['cow', 6, -5], ['sheep', 6, -2], ['villager', 6, 1]
]
/** The names before the items and blocks were told apart. */
const OLD: Partial<Record<string, string>> = { oak_boat: 'boat', oak_sapling: 'sapling' }
/** So many ticks the server has for something: it runs about one command in each. */
const ANSWER = 60, ROOM = 200
const FACES = ['south', 'west', 'north', 'east']

export class Setups {
  private readonly client: Client
  private readonly command: (line: string) => void
  private readonly tell: (result: TaskResult) => void
  private readonly signal: AbortSignal
  private readonly player: string
  private work: Promise<void> = Promise.resolve()

  constructor (client: Client, command: (line: string) => void, tell: (result: TaskResult) => void, signal: AbortSignal, name: string) {
    this.client = client
    this.player = `"${name}"`
    this.command = command
    this.tell = tell
    this.signal = signal
  }

  async all (setups: readonly Setup[]): Promise<void> { for (const setup of SETUPS) if (setups.includes(setup)) await this.run(setup) }

  /** One after another. */
  run (setup: Setup): Promise<void> {
    this.work = this.work.then(async () => {
      if (this.signal.aborted || !SETUPS.includes(setup)) return
      this.tell({ task: setup, state: 'running' })
      try {
        this.tell({ task: setup, state: 'done', text: await this[setup]() })
      } catch (error) { if (!this.signal.aborted) this.tell({ task: setup, state: 'failed', text: (error as Error).message }) }
    })
    return this.work
  }

  give (item: string, count: number): void {
    const name = this.nameOf(item.trim().toLowerCase().replace(/^minecraft:/, '').replaceAll(' ', '_'))
    if (!name) throw new ActionError('not_possible', `This version has no ${item}`)
    this.command(`give ${this.player} ${name} ${Math.max(1, Math.min(2304, Math.trunc(count) || 1))}`)
  }

  gameMode (mode: GameMode): void { if (GAME_MODES.includes(mode)) this.command(`gamemode ${mode} ${this.player}`) }

  private get feet () { const { x, y, z } = this.client.player.position; return { x: Math.floor(x), y: Math.floor(y + 0.01), z: Math.floor(z) } }

  /** The name that the server has for an item; undefined for one that it has not got. */
  private nameOf (item: string): string | undefined {
    const { items } = this.client.state.globals
    return [item, OLD[item]].find(name => name !== undefined && items.has(name))
  }

  /** An item in a slot of the hotbar, with those of its enchantments that the version has; false when it does not come. */
  private async hold (slot: number, item: string, enchantments: Enchantments): Promise<boolean> {
    const { client, client: { player, inventory }, signal } = this, { enchantmentsByName: known } = client.state.world.registry as unknown as { enchantmentsByName: Record<string, unknown> }, wanted = Object.entries(enchantments).filter(([name]) => known[name])
    player.select(slot as 0)
    await client.wait(2, { signal })
    this.command(`replaceitem entity ${this.player} slot.hotbar ${slot} ${item} 1`)
    for (const [name, level] of wanted) this.command(`enchant ${this.player} ${name} ${level}`)
    return this.comes(() => { const held = inventory.at({ container: 'hotbar', slot }); return held?.name === item && compoundsIn(held.nbt?.value['ench']).length >= wanted.length })
  }

  private async comes (test: () => boolean, ticks = ANSWER): Promise<boolean> {
    for (let i = 0; i < ticks; i++) {
      if (test()) return true
      await this.client.wait(1, { signal: this.signal })
    }
    return test()
  }

  async gear (): Promise<string> {
    const { client: { player, inventory }, signal } = this, not: string[] = []
    this.command(`clear ${this.player}`)
    this.command('gamerule keepinventory true')
    await this.comes(() => !inventory.items().length)
    for (const { item, to, enchantments } of WORN) {
      if (!this.nameOf(item)) continue
      if (!await this.hold(0, item, enchantments)) not.push(item)
      await player.equip(item, to, { signal }).catch(() => { not.push(item) })
    }
    for (const [slot, { item, enchantments }] of HELD.entries()) if (this.nameOf(item) && !await this.hold(slot, item, enchantments)) not.push(item)
    player.select(0)
    for (const [item, count] of MORE) if (this.nameOf(item)) this.give(item, count)
    this.command(`xp 30L ${this.player}`)
    const last = this.nameOf(MORE.at(-1)![0])
    await this.comes(() => inventory.items().some(({ item }) => item.name === last), ROOM)
    return not.length ? `Not as wanted: ${[...new Set(not)].join(', ')}` : 'Armour, tools and items are there'
  }

  async elytra (): Promise<string> {
    const { inventory } = this.client
    this.command(`replaceitem entity ${this.player} slot.armor.chest 0 elytra`)
    this.give('firework_rocket', 64)
    if (!await this.comes(() => inventory.at({ container: 'armor', slot: 1 })?.name === 'elytra')) throw new ActionError('not_possible', 'The elytra has not come')
    return 'It is on, with 64 rockets'
  }

  yard (): Promise<string> {
    const { x, y, z } = this.feet
    // a floor in wild land, and room over it
    this.command(`fill ${x - 7} ${y} ${z - 7} ${x + 7} ${y + 4} ${z + 5} air`)
    this.command(`fill ${x - 7} ${y - 1} ${z - 7} ${x + 7} ${y - 1} ${z + 5} grass_block`)
    this.command(`fill ${x - 7} ${y - 1} ${z - 7} ${x + 7} ${y - 1} ${z + 5} grass`)
    for (const [block, east, south] of BLOCKS) this.command(`setblock ${x + east} ${y} ${z + south} ${block}`)
    for (const [type, east, south] of ANIMALS) this.command(`summon ${type} ${x + east}.5 ${y} ${z + south}.5`)
    // a wild one throws its rider off
    this.command(`event entity @e[type=horse,x=${x},y=${y},z=${z},r=12] minecraft:on_tame`)
    return this.stands('crafting_table', 'Workstations to the south; a boat, a minecart and animals to the north')
  }

  portals (): Promise<string> {
    const { x, y, z } = this.feet, west = x - 13
    this.command(`fill ${west - 1} ${y} ${z - 3} ${x - 8} ${y + 5} ${z + 7} air`)
    this.command(`fill ${west - 1} ${y - 1} ${z - 3} ${x - 8} ${y - 1} ${z + 7} stone`)
    this.command(`fill ${west} ${y - 1} ${z - 2} ${west + 3} ${y + 3} ${z - 2} obsidian`)
    this.command(`fill ${west + 1} ${y} ${z - 2} ${west + 2} ${y + 2} ${z - 2} air`)
    this.command(`setblock ${west + 1} ${y} ${z - 2} fire`)
    const south = z + 2
    for (const i of [1, 2, 3]) for (const [dx, dz, face] of [[i, 0, 0], [4, i, 1], [i, 4, 2], [0, i, 3]] as const) this.command(`setblock ${west + dx} ${y - 1} ${south + dz} ${this.frame(face)}`)
    this.command(`fill ${west + 1} ${y - 1} ${south + 1} ${west + 3} ${y - 1} ${south + 3} end_portal`)
    this.command(`spawnpoint ${this.player} ${x} ${y} ${z}`)
    return this.stands('end_portal', 'To the nether and to the end, to the west')
  }

  /** The frame of an end portal with its eye, as commands of the version write its states. */
  private frame (face: number): string {
    const { registry } = this.client.state.world, { version } = registry
    if (version['<']('1.16.210')) return `end_portal_frame ${face + 4}`
    const is = version['>=']('1.20.10') ? '=' : ':', cardinal = version['>=']('1.21.0')
    return `end_portal_frame [${cardinal ? `"minecraft:cardinal_direction"${is}"${FACES[face]}"` : `"direction"${is}${face}`},"end_portal_eye_bit"${is}true]`
  }

  private async stands (block: string, text: string): Promise<string> {
    if (!await this.comes(() => this.client.world.findBlock(block, { distance: 24 }) !== undefined, ROOM)) throw new ActionError('not_possible', `The server has not built it: ${block} is missing`)
    return text
  }

  async heal (): Promise<string> {
    for (const effect of ['instant_health', 'saturation']) this.command(`effect ${this.player} ${effect} 1 4 true`)
    await this.client.wait(2, { signal: this.signal })
    return 'Health and food are full'
  }
}
