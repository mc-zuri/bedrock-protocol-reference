// What a click makes of an item: which states of a block it decides, which the server derives, and which take another click.
import type { BlockFace } from '../protocol/enums.ts'
import type { BlockKind } from '../state/world.ts'
import { faceOf, isSide, like, opposite, quarter, sideOfQuarter, stair, turned, word, type Side, type Value } from './directions.ts'

/** A click as the server takes it. */
export interface Click {
  /** Of the block that is clicked. */
  face: BlockFace
  /** Where the player looks to; undefined between two sides. */
  look: Side | undefined
  /** Where the player is seen from the block, up and down too; undefined where it is not certain. */
  towards: BlockFace | undefined
  /** In the upper half of a side. */
  high: boolean
  /** Of the player, in degrees. */
  yaw: number
}

type Decide = (click: Click, wanted: Value, block: BlockKind) => Value | undefined
const looks = (value: (look: Side) => Value): Decide => ({ look }) => look && value(look)
const isHigh = ({ face, high }: Click): boolean => face === 0 || (face !== 1 && high)
const AXES = ['y', 'y', 'z', 'z', 'x', 'x'] as const
const lies = (look: Side): string => AXES[look] === 'z' ? 'north_south' : 'east_west'

/** By the name of the block and the state, without "minecraft:": the first that fits counts. */
const RULES: ReadonlyArray<readonly [name: RegExp, state: string, decide: Decide]> = [
  // only their pillars lie
  [/^(quartz|purpur)_block$/, 'pillar_axis', ({ face }, _, { states }) => states['chisel_type'] === 'lines' ? AXES[face] : 'y'],
  [/./, 'pillar_axis', ({ face }) => AXES[face]],
  [/./, 'vertical_half', click => isHigh(click) ? 'top' : 'bottom'],
  [/./, 'top_slot_bit', click => Number(isHigh(click))],
  [/./, 'upside_down_bit', click => Number(isHigh(click))],
  [/./, 'weirdo_direction', looks(stair)],
  [/torch/, 'torch_facing_direction', ({ face }) => face === 1 ? 'top' : isSide(face) ? word(opposite(face)) : undefined],
  [/^lever$/, 'lever_direction', ({ face, look }) => isSide(face) ? word(face) : look && `${word(face)}_${lies(look)}`],
  [/standing_(sign|banner)$/, 'ground_sign_direction', ({ face, yaw }) => {
    const sixteenth = ((yaw + 180) % 360 + 360) % 360 / 22.5
    // near the border between two nobody knows
    return face !== 1 || Math.abs(sixteenth - Math.floor(sixteenth) - 0.5) < 0.2 ? undefined : Math.round(sixteenth) % 16
  }],
  [/(ladder|wall_sign|wall_banner)$/, 'facing_direction', ({ face }) => isSide(face) ? face : undefined],
  [/(button|lightning_rod|frame)$/, 'facing_direction', ({ face }) => face],
  [/^end_rod$/, 'facing_direction', ({ face }) => isSide(face) ? opposite(face) : face],
  [/^hopper$/, 'facing_direction', ({ face }) => isSide(face) ? opposite(face) : 0],
  [/amethyst/, 'block_face', ({ face }, wanted) => like(wanted, face)],
  [/^observer$/, 'facing_direction', ({ towards }, wanted) => towards === undefined ? undefined : like(wanted, opposite(towards))],
  [/^(sticky_)?piston$/, 'facing_direction', ({ towards }) => towards !== undefined && isSide(towards) ? opposite(towards) : towards],
  [/^(dispenser|dropper|barrel|.*command_block)$/, 'facing_direction', ({ towards }) => towards],
  [/chest$|furnace$|smoker$|stonecutter_block$|glazed_terracotta$/, 'facing_direction', looks(opposite)],
  [/trapdoor$/, 'direction', looks(look => stair(opposite(look) as Side))],
  [/door$/, 'direction', looks(look => quarter(turned(look, 1)))],
  [/door$/, 'cardinal_direction', looks(look => word(turned(look, 1)))],
  [/^bed$|fence_gate$|campfire$/, 'direction', looks(quarter)],
  [/campfire$/, 'cardinal_direction', looks(word)],
  [/anvil$/, 'direction', looks(look => quarter(turned(look, 1)))],
  [/anvil$/, 'cardinal_direction', looks(look => word(turned(look, -1)))],
  [/^(bell|grindstone)$/, 'attachment', ({ face }, wanted) => face === 1 ? 'standing' : !isSide(face) ? 'hanging' : wanted === 'multiple' ? wanted : 'side'],
  [/^(bell|grindstone)$/, 'direction', ({ face, look }) => isSide(face) ? quarter(face) : look && quarter(opposite(look) as Side)],
  [/pumpkin$|repeater$|comparator$|lectern$|loom$|bee_?(hive|_nest)$|beehive$|chiseled_bookshelf$|decorated_pot$/, 'direction', looks(look => quarter(opposite(look) as Side))],
  [/./, 'cardinal_direction', looks(look => word(opposite(look)))],
  [/lantern$/, 'hanging', ({ face }) => Number(face === 0)]
]

/** What the neighbours, the power and the time make of a block: it is not compared. */
const DERIVED = /^(wall_post_bit|wall_connection_type_.*|connection_.*|redstone_(north|south|east|west)|locked|corner|in_wall_bit|(button_pressed|powered|triggered|toggle|update|persistent|occupied|output_lit|dead|age)_bit|redstone_signal|rail_data_bit|item_frame_.*|no_drop_bit|explode_bit|rail_direction|cracked_state|growing_plant_age|kelp_age)$/
/** What another click with the hand changes. */
const TURNS: Readonly<Record<string, (from: number, to: number) => number>> = { open_bit: () => 1, output_subtract_bit: () => 1, repeater_delay: (from, to) => (to - from + 4) % 4 }

/** They are two of a kind, by whether they have power or light. */
const TWINS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(un)?powered_(repeater|comparator)$/, '$2'], [/^unlit_redstone_torch$/, 'redstone_torch'], [/^lit_(.*redstone_(lamp|ore)|(blast_)?furnace|smoker)$/, '$1'],
  [/^redstone_wire$/, 'redstone'], [/^(wall|standing)_sign$/, 'oak_sign'], [/^darkoak_(wall|standing)_sign$/, 'dark_oak_sign'], [/_(wall|standing)_sign$/, '_sign'], [/^(wall|standing)_banner$/, 'banner'],
  [/^real_double_/, ''], [/^double_/, ''], [/_double_(\w*slab\d?)$/, '_$1'], [/^trip_?wire$/, 'string'], [/^item\./, '']
]
/** They are no blocks that a player places, or it takes more than that. */
const NOT_PLACED = /air$|water|lava|fire$|portal|^bedrock$|bubble|piston_?arm|moving_?block|candle_cake|scaffolding|vines?$|skull|_head$|command_block|structure_block|jigsaw|barrier|light_block|kelp|seagrass|stem$(?<!(crimson|warped)_stem)|wheat|carrots|potatoes|beetroot|cocoa|reeds|farmland|coral_fan|glow_lichen|sculk_vein|chorus|cave_vines|dripleaf|snow_layer|powder_snow|banner|^(tall_grass|large_fern|sunflower|lilac|rose_bush|peony|pitcher_plant|double_plant)$/
const DOUBLE = /double_.*slab\d?$/

const plain = (state: string): string => state.replace('minecraft:', '')
const ruleOf = (name: string, state: string): Decide | undefined => RULES.find(([names, key]) => key === plain(state) && names.test(name))?.[2]

/** The name of the item that places a block, and that both of two twins have. */
export const itemName = (name: string): string => TWINS.reduce((known, [from, to]) => known.replace(from, to), name)
/** Two slabs in one cell. */
export const isDouble = ({ name }: BlockKind): boolean => DOUBLE.test(name)
const isIron = ({ name }: BlockKind): boolean => name.startsWith('iron_')

/** The second cell of what fills two, and the way from there to the first: the upper half of a door, and the head of a bed. */
export function otherHalf ({ name, states }: BlockKind): { isSecond: boolean, towards: BlockFace } | undefined {
  if (/(^|_)door$/.test(name)) return Number(states['upper_block_bit']) ? { isSecond: true, towards: 0 } : { isSecond: false, towards: 1 }
  if (name !== 'bed') return undefined
  const isHead = Number(states['head_piece_bit']) === 1, head = ([3, 4, 2, 5] as const)[Number(states['direction']) as 0]
  return { isSecond: isHead, towards: isHead ? opposite(head) : head }
}

/** Whether a state is not compared: the lower half of a door has its facing, and the upper one its hinge. */
function isLoose ({ name, states }: BlockKind, state: string): boolean {
  const key = plain(state)
  if (DERIVED.test(key)) return true
  if (/(^|_)door$/.test(name)) return Number(states['upper_block_bit']) ? /direction|open_bit/.test(key) : key === 'door_hinge_bit'
  return isDouble({ name, states }) && /^(vertical_half|top_slot_bit)$/.test(key)
}

/** The states that are of another kind of block, such as the wood of old planks: its item has them too. */
export const variantsOf = (block: BlockKind): Array<[string, Value]> =>
  Object.entries(block.states).filter(([key]) => !isLoose(block, key) && !ruleOf(block.name, key) && !(plain(key) in TURNS) && !/^(upper_block|head_piece|door_hinge)_bit$/.test(key))

/** Why the player can not place it; undefined when it can. `usual` is the block as the game has it first. */
export function whyNot (block: BlockKind, usual: BlockKind | undefined): string | undefined {
  if (!usual) return 'this version has no such block'
  if (NOT_PLACED.test(block.name)) return 'nobody places it with one item'
  if (isIron(block) && block.states['open_bit'] === 1 && !isLoose(block, 'open_bit')) return 'only power opens it'
  const more = variantsOf(block).find(([key, value]) => typeof value === 'number' && value !== usual.states[key])
  return more && `it takes more than a click: ${plain(more[0])} is ${more[1]}`
}

/** Whether what stands there is what is wanted. */
export function matches (wanted: BlockKind, there: BlockKind): boolean {
  if ((itemName(wanted.name) !== itemName(there.name) || isDouble(wanted) !== isDouble(there))) return false
  return Object.entries(wanted.states).every(([key, value]) => isLoose(wanted, key) || !(key in there.states) || there.states[key] === value || isAlike(value, there.states[key]!))
}

/** A bell has another block across from its wall, or none. */
const isAlike = (a: Value, b: Value): boolean => [a, b].every(value => value === 'side' || value === 'multiple')

/** How many clicks with the hand make it what is wanted; undefined when they do not. */
export function turnsTo (wanted: BlockKind, there: BlockKind): number | undefined {
  const other = Object.keys(wanted.states).filter(key => plain(key) in TURNS && !isLoose(wanted, key) && there.states[key] !== wanted.states[key])
  if (!other.length || isIron(wanted) || !matches({ ...wanted, states: { ...wanted.states, ...Object.fromEntries(other.map(key => [key, there.states[key]!])) } }, there)) return undefined
  return other.reduce((sum, key) => sum + TURNS[plain(key)]!(Number(there.states[key]), Number(wanted.states[key])), 0)
}

/** Whether the first click on a block gives it the states that are wanted. */
export function gives (wanted: BlockKind, click: Click): boolean {
  if (/^bed$|(^|_)door$/.test(wanted.name) && click.face !== 1) return false
  if (/wall_sign$/.test(wanted.name) ? !isSide(click.face) : /standing_sign$/.test(wanted.name) && click.face !== 1) return false
  return Object.entries(wanted.states).every(([key, value]) => {
    if (isLoose(wanted, key)) return true
    const decide = ruleOf(wanted.name, key)
    return !decide || decide(click, value, wanted) === value
  })
}

/** Whether a click with the hand leaves the facing of a block: a gate opens away from the player, and turns round for that. */
export function leaves ({ name, states }: BlockKind, { look }: Click): boolean {
  if (!name.endsWith('fence_gate')) return true
  const { direction, 'minecraft:cardinal_direction': facing } = states
  return look !== undefined && opposite(look) !== (facing === undefined ? sideOfQuarter(direction!) : faceOf(facing))
}

/** Whether any click on a face may do that, wherever the player stands. */
export const mayGive = (wanted: BlockKind, face: BlockFace): boolean =>
  ([2, 3, 4, 5] as const).some(look => [false, true].some(high => ([0, 1, 2, 3, 4, 5] as const).some(towards => Array.from({ length: 16 }, (_, i) => i * 22.5).some(yaw => gives(wanted, { face, look, towards, high, yaw })))))

/** Whether it matters where the player looks to: the server has to know that before the click. */
export const followsLook = (wanted: BlockKind): boolean =>
  !([2, 3, 4, 5] as const).every(look => ([0, 1, 2, 3, 4, 5] as const).some(face => [false, true].some(high => gives(wanted, { face, look, towards: opposite(look), high, yaw: 0 }))))

/** The states that the click decides, as the server should have them; for the tests on real servers. */
export const decided = (block: BlockKind, click: Click): Record<string, Value | undefined> =>
  Object.fromEntries(Object.entries(block.states).flatMap(([key, value]) => { const decide = isLoose(block, key) ? undefined : ruleOf(block.name, key); return decide ? [[key, decide(click, value, block)]] : [] }))
