// The screen that the server has open for the player, and what it offers.
import type { Tagged } from '../protocol/nbt.ts'
import type { MCProtocol, Vec3, WindowId, WindowType } from '../protocol/packets.ts'

export type Equip = 'saddle' | 'armor'

/** An open screen. */
export interface Window {
  id: WindowId
  type: WindowType
  position?: Vec3
  /** Set when an entity was opened. */
  entityId?: bigint
  /** The numbers of container_set_data: the progress of a furnace or of a brewing stand. */
  data: Record<number, number>
  /** What the first slots of a horse are for. */
  equips?: Equip[]
  /** The server has sent what is in it. */
  filled: boolean
}

export type EnchantOption = MCProtocol.Bedrock.Read.Types.EnchantOption

export interface ScreenState {
  /** The server allows requests only while there is one. */
  window?: Window | undefined
  /** The recipe that is chosen in the stonecutter, an index of `stoneRecipes`. */
  chosen?: number | undefined
  /** What is typed in the name box of the anvil. */
  typed?: string | undefined
  /** The sign that the player writes on. */
  sign?: { readonly position: Vec3, readonly front: boolean } | undefined
  /** A container that only a script of the server has; `asked` when the server wants it closed. */
  virtual?: { readonly session: bigint, readonly title: string, asked?: boolean } | undefined
  /** What the enchanting table offers. */
  enchantOptions: EnchantOption[]
  /** What the open villager offers: the recipes of update_trade's NBT. */
  offers: Tagged[]
}
