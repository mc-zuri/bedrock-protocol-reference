// All that the client knows, apart from the connection. The handlers change it, and send nothing; the client's systems, actions and
// screens read it, and are the only ones that send.
//   globals    for the whole session: the version, and what the server has: blocks, items, recipes, the creative inventory
//   player     who and where the player is
//   inventory  what is in the slots
//   screen     the open screen, and what it offers
//   entities   the ones around the player
//   world      the blocks around the player
//   environment  the time, the weather, the difficulty and the spawn points
//   requests   the item stack requests, and their answers
import type { BossBar } from './bosses.ts'
import { createScoreboard, type ScoreboardState } from './scoreboard.ts'
import { createEnvironment, type EnvironmentState } from './environment.ts'
import type { MapsState } from './maps.ts'
import minecraftData from 'minecraft-data/data.js'
import prismarineRegistry from 'prismarine-registry'
import type { Registry } from 'prismarine-registry'
import { ItemCodec, type Context, type Item } from '../protocol/items.ts'
import type { GameMode, Vec3 } from '../protocol/packets.ts'
import type { Response } from '../protocol/requests.ts'
import { versionInfo } from '../protocol/version-info.ts'
import { createChat, type ChatState } from './chat.ts'
import { createCommands, type CommandsState } from './commands.ts'
import { createForms, type FormsState } from './forms.ts'
import { createInput, type InputState } from './input.ts'
import { InventoryState } from './inventory.ts'
import { createPacks, type PacksState } from './packs.ts'
import { createPlayer, type PlayerState } from './player.ts'
import type { Recipe } from './recipes.ts'
import type { ScreenState } from './screen.ts'
import { createWorld, type WorldState } from './world.ts'

/** The registries of the session. */
export interface Globals extends Context {
  /** The blocks and the items, by their network ids: start_game and item_registry set them. */
  registry: Registry
  /** The server breaks blocks itself: the client only says what it digs. Servers do so from 1.21, unless they are set up otherwise. */
  serverBreaks: boolean
  /** The world's: a player with the mode 'fallback' has this one. */
  gameMode: GameMode
  /** The game rules, by their names in lower case. */
  rules: Map<string, unknown>
  recipes: Recipe[]
  /** The names of the recipes that the player has unlocked, where the server says it. */
  unlocked?: Set<string>
  creative: CreativeEntry[]
  /** Item tags sent by the server in item_component or item_registry (without minecraft: namespace). */
  itemTags: Map<string, Set<string>>
}

export interface CreativeEntry { id: number, item: Item }
/** What an entity wears and holds, where the server has said it. */
/** Where an item is of use: in a hand, or worn. */
export type EquipmentSlot = 'mainhand' | 'offhand' | 'head' | 'chest' | 'legs' | 'feet'
/** `body` is for the armor of a horse, a wolf and the like. */
export type Equipment = Partial<Record<EquipmentSlot | 'body', Item>>

export interface Entity {
  /** "cow" */
  type: string
  uniqueId: bigint
  /** Where the last packet has it, not where the client shows it. */
  position: Vec3
  /** Where it has appeared. */
  start?: Vec3
  /** It has been killed, and is there until its animation is over. */
  dying?: boolean
  /** A firework rocket that has gone off. */
  burst?: boolean
  rotation: { pitch: number, yaw: number, headYaw: number }
  velocity: Vec3
  onGround: boolean
  /** By name: "minecraft:movement". */
  attributes: Map<string, number>
  /** By key: "flags", "boundingbox_width". */
  metadata: Map<string, unknown>
  /** From its position, where its metadata does not say how large it is. */
  box?: readonly number[]
  /** The tick in which it has come. */
  since?: bigint
  /** What lies there, of a dropped item. */
  item?: Item
  /** The runtime id of who has picked it up: it goes with the next packets. */
  takenBy?: bigint
  /** A fish pulls at this fishing hook, or has. */
  bites?: boolean
  /** It has come out of the water with a fishing hook. */
  fished?: boolean
  equipment?: Equipment
}

export interface RequestsState {
  /** The id of the last request: they are negative and go down by 2. */
  last: number
  /** The same for what a transaction does to the slots: the server takes even ids only. */
  lastLegacy: number
  /** The answers that nobody has taken yet, by request id. */
  responses: Map<number, Response>
}

export interface ClientState {
  globals: Globals
  player: PlayerState
  input: InputState
  inventory: InventoryState
  screen: ScreenState
  /** By runtime id. */
  entities: Map<bigint, Entity>
  world: WorldState
  environment: EnvironmentState
  requests: RequestsState
  commands: CommandsState
  chat: ChatState
  forms: FormsState
  packs: PacksState
  maps: MapsState
  /** The players in the list, by unique id: their names, and their Xbox user ids. */
  listed: Map<bigint, { name: string, xuid: string, uuid?: string }>
  /** By the unique id of the boss. */
  bosses: Map<bigint, BossBar>
  scoreboard: ScoreboardState
  /** What a handler has failed at. */
  problems: Error[]
}

export function createGlobals (version: string): Globals {
  const info = versionInfo(version), registry = prismarineRegistry(`bedrock_${version}`)
  // its loader leaves them out
  registry.blockSelectionShapes ??= minecraftData.bedrock[registry.version.minecraftVersion]?.blockSelectionShapes
  return { version: info, registry, items: new ItemCodec(info, registry), serverBreaks: false, gameMode: 'survival', rules: new Map(), recipes: [], creative: [], itemTags: new Map() }
}

export function createState (globals: Globals): ClientState {
  const problems: Error[] = []
  return {
    globals,
    player: createPlayer(),
    input: createInput(),
    inventory: new InventoryState(),
    screen: { enchantOptions: [], offers: [] },
    entities: new Map(),
    world: createWorld(globals.registry, problems),
    environment: createEnvironment(),
    requests: { last: 1, lastLegacy: -2, responses: new Map() },
    commands: createCommands(),
    chat: createChat(),
    forms: createForms(),
    packs: createPacks(),
    maps: { known: new Set(), wanted: [] },
    listed: new Map(),
    bosses: new Map(),
    scoreboard: createScoreboard(),
    problems
  }
}
