// What using the item in the hand does to the player's slots: the client says it with the use, and does not wait for the server.
import { isNewBook, withPages } from './book.ts'
import { inHand } from './using.ts'
import type { Place } from './inventory.ts'
import type { ClientState } from './state.ts'
import type { Item } from '../protocol/items.ts'
import { Enchantment } from '../protocol/enums.ts'
import { enchantmentIn, int, numberIn, root } from '../protocol/nbt.ts'
import { own, ownStacks } from './inventory.ts'
import { blockName, runtimeIdAt } from './world.ts'
import type { Vec3 } from '../protocol/packets.ts'

export interface SlotChange { readonly place: Place, readonly before: Item | undefined, readonly after: Item | undefined }

const WORN = [/_helmet$/, /_chestplate$|^elytra$/, /_leggings$/, /_boots$/]
const THROWN = /^(ender_pearl|wind_charge|snowball|egg|experience_bottle|splash_potion|lingering_potion)$/
/** They turn a click into something of their own, whatever is in the hand. */
export const TAKES_CLICKS = /crafting_table|furnace|smoker|chest|barrel|shulker_box|anvil|table$|grindstone|stonecutter|loom|lectern|jukebox|brewing_stand|beacon|hopper|dropper|dispenser|crafter|composter|cauldron|door$|gate$|button$|lever|bed$|bell|note_block|repeater|comparator|daylight_detector|_sign$|frame$|cake|candle|flower_pot|respawn_anchor|decorated_pot|compound_creator|material_reducer|element_constructor|structure_block|command_block|jigsaw/
/** The ticks after which a bow shoots. */
const DRAWN = 3n
/** The ticks after which a trident is ready to be thrown. */
export const CHARGED = 10n
const PLACED = /_sign$|^(painting|bed)$/

const one = (item: Item): Item | undefined => item.count > 1 ? { ...item, count: item.count - 1 } : undefined
const inHandTurns = (state: ClientState, before: Item, after: Item | undefined): SlotChange[] => [{ place: own(state.player.selected), before, after }]
const isEndless = ({ player }: ClientState): boolean => player.gameMode === 'creative'

/** A sign, a painting and a bed: not blocks as items, but they are placed. */
export const isHung = (item: Item | undefined): boolean => item !== undefined && PLACED.test(item.name)

export const isThrown = (item: Item | undefined): boolean => item !== undefined && THROWN.test(item.name)

/** Armor goes on when nothing is worn there, what is thrown is gone, a new book opens, and a rod pulls its hook in. */
export function usedInAir (state: ClientState): SlotChange[] {
  const item = inHand(state)
  if (!item) return []
  if (isThrown(item)) return isEndless(state) ? [] : inHandTurns(state, item, one(item))
  // the server has the hook in the rod, and the client takes it out when it pulls the hook in
  if (item.nbt?.value['FishingHookId']) { const { FishingHookId: _hook, ...rest } = item.nbt.value; return inHandTurns(state, item, { ...item, nbt: root(rest) }) }
  if (isNewBook(item)) return inHandTurns(state, item, withPages(item, []))
  const slot = WORN.findIndex(name => name.test(item.name)), place: Place = { container: 'armor', slot }
  if (slot < 0 || state.inventory.at(place)) return []
  return [...inHandTurns(state, item, undefined), { place, before: undefined, after: item }]
}

/** Whether the block does something itself when it is clicked, such as a chest that opens. */
export const takesClick = ({ world, player }: ClientState, position: Vec3): boolean => TAKES_CLICKS.test(nameAt(world, position)) && !player.flags.sneaking

const nameAt = (world: ClientState['world'], position: Vec3): string => {
  const id = runtimeIdAt(world, position)
  return id === undefined ? '' : blockName(world, id).replace(/^minecraft:|\[.*/g, '')
}

/** What a bucket gets there: a source, also one that has just been poured out. */
function liquidAt ({ world }: ClientState, position: Vec3): string | undefined {
  const id = runtimeIdAt(world, position)
  return id === undefined ? undefined : /^(?:minecraft:)?(?:flowing_)?(water|lava)\[liquid_depth=0\]$/.exec(blockName(world, id))?.[1]
}

export const isLiquid = (state: ClientState, position: Vec3): boolean => liquidAt(state, position) !== undefined

/** What a click on a block does to the hand; `places` when the item goes into the world. */
export function usedOnBlock (state: ClientState, position: Vec3): { changes: SlotChange[], places: boolean } {
  const item = inHand(state)
  if (!item) return { changes: [], places: false }
  const block = nameAt(state.world, position)
  const turns = (after: Item | undefined, places: boolean) => ({ changes: isEndless(state) ? [] : inHandTurns(state, item, after), places })
  // until 1.26.51 the client leaves it to the server to take it
  if ((block === 'jukebox' && item.name.startsWith('music_disc_')) || (block === 'lectern' && /^(writable|written)_book$/.test(item.name))) return state.globals.version.protocol < 2225 ? { changes: [], places: false } : turns(one(item), false)
  if (takesClick(state, position)) return { changes: [], places: false }
  const { nbt: _nbt, ...plain } = item
  if (item.name === 'water_bucket' || item.name === 'lava_bucket') return turns({ ...plain, name: 'bucket' }, true)
  const liquid = item.name === 'bucket' && item.count === 1 ? liquidAt(state, position) : undefined
  if (liquid) return turns({ ...plain, name: `${liquid}_bucket` }, true)
  return item.blockId || isHung(item) ? turns(one(item), true) : { changes: [], places: false }
}

/** How much a tool wears when it breaks a block. */
export const wearOf = ({ name }: Item): number => /^shears$|_(pickaxe|axe|shovel|hoe)$/.test(name) ? 1 : name.endsWith('_sword') ? 2 : 0

export const worn = (item: Item, by: number): Item => ({ ...item, nbt: root({ ...item.nbt?.value, Damage: int((numberIn(item.nbt?.value['Damage']) ?? 0) + by) }) })

/** What the tool in the hand becomes by a block that it breaks. Until 1.17.0 the server knows one that was crafted as worn by 0, which the client has no tag for, and lets no other one break a block. */
export function breaksWith (state: ClientState): SlotChange[] {
  const tool = inHand(state), by = tool ? wearOf(tool) : 0
  return tool && by ? inHandTurns(state, state.globals.version.protocol < 448 ? worn(tool, 0) : tool, worn(tool, by)) : []
}

/** A drawn bow takes the first arrow, and wears. A trident that is ready is gone, but for one with riptide. */
export function shot (state: ClientState): SlotChange[] {
  const { player: { using, tick } } = state, bow = inHand(state)
  if (bow?.name === 'trident') return !using || tick - using.since < CHARGED || isEndless(state) || enchantmentIn(bow.nbt, Enchantment.Riptide) ? [] : inHandTurns(state, bow, undefined)
  if (bow?.name !== 'bow' || !using || tick - using.since < DRAWN || isEndless(state)) return []
  const [arrow] = ownStacks(state.inventory.at, 'arrow')
  if (!arrow) return []
  return [{ place: arrow.place, before: arrow.item, after: one(arrow.item) }, ...inHandTurns(state, bow, worn(bow, 1))]
}

/** Throws one of the hand away, or all of it. */
export function dropped (state: ClientState, all: boolean): SlotChange[] {
  const item = inHand(state)
  return item ? inHandTurns(state, item, all ? undefined : one(item)) : []
}
