// How fast the player breaks a block. The server says it too, but only when the client has already begun.
import minecraftData from 'minecraft-data/data.js'
import { Enchantment } from '../protocol/enums.ts'
import type { Item } from '../protocol/items.ts'
import { enchantmentIn } from '../protocol/nbt.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { PlayerState } from './player.ts'
import type { ClientState } from './state.ts'
import { inHand } from './using.ts'
import { blockKind, blockName, runtimeIdAt, type WorldState } from './world.ts'

/** By what a tool is made of. */
const SPEEDS: Partial<Record<string, number>> = { wooden: 2, stone: 4, copper: 5, iron: 6, diamond: 8, golden: 12, netherite: 9 }
/** The effects by their numbers. */
const HASTE = 3, FATIGUE = 4, CONDUIT_POWER = 26
const HELMET = 0
/** The client counts in 32 bits, step by step: the percent of a block that is let go shows it. */
const f = Math.fround

interface BlockFacts { hardness?: number | null, material?: string, harvestTools?: Record<number, boolean> }
/** By version: what minecraft-data has, whose numbers of items are not those of the server. */
const KNOWN = new Map<string, { blocks: Map<string, BlockFacts>, items: Map<number, string> }>()

function factsOf ({ registry: { version: { minecraftVersion } } }: WorldState): { blocks: Map<string, BlockFacts>, items: Map<number, string> } {
  const known = KNOWN.get(minecraftVersion)
  if (known) return known
  const { blocks, items } = minecraftData.bedrock[minecraftVersion] as unknown as { blocks: Array<BlockFacts & { name: string }>, items: Array<{ id: number, name: string }> }
  const facts = { blocks: new Map(blocks.map(block => [block.name, block])), items: new Map(items.map(({ id, name }) => [id, name])) }
  KNOWN.set(minecraftVersion, facts)
  return facts
}

/** What an item does to a block, without enchantments: 1 when it is not for it. */
function toolSpeed (item: Item, block: string, material: string): number {
  if (item.name === 'shears') return block === 'web' || /leaves/.test(material) ? 15 : material === 'wool' ? 5 : 1
  const [, made = '', kind = ''] = /^(.*)_(pickaxe|shovel|axe|hoe|sword)$/.exec(item.name) ?? []
  if (kind === 'sword') return block === 'web' ? 15 : /sword_instantly/.test(material) ? 30 : /sword_efficient|leaves|vine/.test(material) ? 1.5 : 1
  return kind && material.split(';').includes(`mineable/${kind}`) ? SPEEDS[made] ?? 1 : 1
}

/** How strong the effects are that make the hand faster and slower. */
function levelsOf ({ effects }: Pick<PlayerState, 'effects'>): { boost: number, fatigue: number } {
  const level = (id: number) => { const effect = effects.get(id); return effect ? effect.amplifier + 1 : 0 }
  return { boost: Math.max(level(HASTE), level(CONDUIT_POWER)), fatigue: level(FATIGUE) }
}

/** The ticks between two swings of the arm: it begins again after half of one, which takes 6 ticks without effects. */
export function swingTicks (player: Pick<PlayerState, 'effects'>): bigint {
  const { boost, fatigue } = levelsOf(player)
  return BigInt(Math.max(0, Math.trunc((boost ? 6 - boost : 6 + 2 * fatigue) / 2)) + 1)
}

/** Whether an item, or the bare hand, gets out of a block what it drops: not of one that only the server knows. */
export function harvests ({ world }: Pick<ClientState, 'world'>, runtimeId: number, item: Item | undefined): boolean {
  const { blocks, items } = factsOf(world), known = blocks.get(blockKind(world, runtimeId).name)
  return known !== undefined && (!known.harvestTools || (item !== undefined && Object.keys(known.harvestTools).some(id => items.get(Number(id)) === item.name)))
}

/** How much of a block breaks in a tick, with what is in the hand or with another item: 1 and more is one tick, and 0 is never; undefined for a block that only the server knows. */
export function digSpeed (state: ClientState, runtimeId: number, item = inHand(state)): number | undefined {
  const { player, player: { position: { x, y, z } }, world, inventory } = state
  const { blocks } = factsOf(world), { name } = blockKind(world, runtimeId)
  const known = blocks.get(name)
  if (!known) return undefined
  const { hardness, material = '' } = known
  if (hardness === 0) return Infinity
  // bedrock
  if (!hardness || hardness < 0) return 0
  let speed = item ? toolSpeed(item, name, material) : 1
  const efficiency = item && speed > 1 ? enchantmentIn(item.nbt, Enchantment.Efficiency) : 0
  if (efficiency) speed += efficiency ** 2 + 1
  const { boost, fatigue } = levelsOf(player)
  if (boost) speed = f(speed * f(f(boost * f(0.2)) + 1))
  if (fatigue) speed = f(speed * f(0.3) ** fatigue)
  if (player.riding || (!player.onGround && !player.abilities.flying)) speed = f(speed / 5)
  const eyes = { x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) }
  if (isWater(world, eyes) && !enchantmentIn(inventory.at({ container: 'armor', slot: HELMET })?.nbt, Enchantment.AquaAffinity)) speed = f(speed / 5)
  let rate = f(f(speed / f(hardness)) / (harvests(state, runtimeId, item) ? 30 : 100))
  if (boost) rate = f(rate * f(1.2) ** boost)
  if (fatigue) rate = f(rate * f(0.7) ** fatigue)
  return rate
}

function isWater (world: WorldState, at: Vec3): boolean {
  return ([0, 1] as const).some(layer => { const id = runtimeIdAt(world, at, layer); return id !== undefined && /water/.test(blockName(world, id)) })
}
