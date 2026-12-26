// All that the client knows of the game: plain data. Handlers change it, packets and actions are made from it.
import { Inventory } from './inventory.ts'
import type { Item, ItemCodec } from './items.ts'
import type { Tagged } from '@bedrock-reference/core/nbt'
import type { GameMode, MCProtocol, Vec3, WindowId, WindowType } from '@bedrock-reference/core'
import type { Recipe } from './recipes.ts'
import type { Response } from './requests.ts'
import type { VersionInfo } from './version.ts'

/** An open screen. */
export interface Window {
  id: WindowId
  type: WindowType
  position?: Vec3
  /** Set when an entity was opened. */
  entityId?: bigint
  /** The numbers of container_set_data: the progress of a furnace or of a brewing stand. */
  data: Record<number, number>
  /** The server has sent what is in it. */
  filled: boolean
}

export interface Entity { type: string, uniqueId: bigint, position: Vec3 }
export interface CreativeEntry { id: number, item: Item }
export type EnchantOption = MCProtocol.Bedrock.Read.Types.EnchantOption

export interface State {
  entityId: bigint
  gameMode: GameMode
  /** Of the eyes. */
  position: Vec3
  rotation: { pitch: number, yaw: number }
  /** The server has moved the player, and the next input says that the client has followed. */
  teleported: boolean
  /** The number of the next input. */
  tick: bigint
  /** The hotbar slot that is in the hand. */
  selected: number
  inventory: Inventory
  /** The open screen; the server allows requests only while there is one. */
  window?: Window | undefined
  /** The id of the last request: they are negative and go down by 2. */
  lastRequest: number
  /** The answers that nobody has taken yet, by request id. */
  responses: Map<number, Response>
  /** What the enchanting table offers. */
  enchantOptions: EnchantOption[]
  /** What the open villager offers: the recipes of update_trade's NBT. */
  offers: Tagged[]
  recipes: Recipe[]
  creative: CreativeEntry[]
  /** The runtime ids of the blocks that the server has updated, by `blockKey`. */
  blocks: Map<string, number>
  /** By runtime id. */
  entities: Map<bigint, Entity>
}

/** What a packet's form depends on: the version, and the items that the server has named. */
export interface Context { version: VersionInfo, items: ItemCodec }

export const createState = (known: Partial<State> = {}): State => ({
  entityId: 0n,
  gameMode: 'survival',
  position: { x: 0, y: 0, z: 0 },
  rotation: { pitch: 0, yaw: 0 },
  teleported: false,
  tick: 0n,
  selected: 0,
  inventory: new Inventory(),
  lastRequest: 1,
  responses: new Map(),
  enchantOptions: [],
  offers: [],
  recipes: [],
  creative: [],
  blocks: new Map(),
  entities: new Map(),
  ...known
})

export const blockKey = ({ x, y, z }: Vec3): string => `${x} ${y} ${z}`
