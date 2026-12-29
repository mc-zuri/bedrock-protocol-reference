// Finite protocol values as erasable const objects and union types (compatible with Node's native TypeScript execution).

/** The six faces of a block on the wire. */
export const BlockFace = {
  Down: 0,
  Up: 1,
  North: 2,
  South: 3,
  West: 4,
  East: 5
} as const
export type BlockFace = (typeof BlockFace)[keyof typeof BlockFace]

/** Used by inventory_transaction `click_air` when no block face is clicked. */
export const AIR_FACE = 255 as const
export type ClickFace = BlockFace | typeof AIR_FACE

/** Block storage layer: 0 is the main block, 1 is the extra/liquid layer (waterlogging). */
export const BlockLayer = {
  Normal: 0,
  Liquid: 1
} as const
export type BlockLayer = (typeof BlockLayer)[keyof typeof BlockLayer]

/** Hotbar slots 0 to 8. */
export type HotbarSlot = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

/** Main inventory slots 9 to 35. */
export type MainInventorySlot =
  | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17
  | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26
  | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34 | 35

/** All 36 slots of the player's inventory (0..8 hotbar, 9..35 main inventory). */
export type PlayerSlot = HotbarSlot | MainInventorySlot

/** Bedrock world dimensions. */
export const Dimension = {
  Overworld: 0,
  Nether: 1,
  End: 2
} as const
export type Dimension = (typeof Dimension)[keyof typeof Dimension]

/** Mob effect IDs valid for beacon payments (`None` is allowed only as `secondary`). */
export const BeaconEffect = {
  None: 0,
  Speed: 1,
  Haste: 3,
  Strength: 5,
  JumpBoost: 8,
  Regeneration: 10,
  Resistance: 11
} as const
export type BeaconSecondaryEffect = (typeof BeaconEffect)[keyof typeof BeaconEffect]
export type BeaconPrimaryEffect = Exclude<BeaconSecondaryEffect, typeof BeaconEffect.None>

/** Enchanting table offer indices: 0 top (1 lapis), 1 middle (2 lapis), 2 bottom (3 lapis). */
export const EnchantOffer = {
  Top: 0,
  Middle: 1,
  Bottom: 2
} as const
export type EnchantOffer = (typeof EnchantOffer)[keyof typeof EnchantOffer]

/** Number of bottles to brew at once in a brewing stand. */
export type BrewingBottleCount = 1 | 2 | 3

/** `serverbound_loading_screen` packet types (from 1.21.20). */
export const LoadingScreenType = {
  Unknown: 0,
  Start: 1,
  End: 2
} as const
export type LoadingScreenType = (typeof LoadingScreenType)[keyof typeof LoadingScreenType]

/** MovePlayerPacket position modes (native Player::move). */
export const MoveMode = {
  Normal: 'normal',
  Reset: 'reset',
  Teleport: 'teleport',
  Rotation: 'rotation'
} as const
export type MoveMode = (typeof MoveMode)[keyof typeof MoveMode]

/** `container_set_data` property IDs for furnaces, blast furnaces, and smokers. */
export const FurnaceProperty = {
  TickCount: 0,
  LitTime: 1,
  LitDuration: 2,
  StoredXp: 3,
  FuelAux: 4
} as const
export type FurnaceProperty = (typeof FurnaceProperty)[keyof typeof FurnaceProperty]

/** `container_set_data` property IDs for brewing stands. */
export const BrewingProperty = {
  BrewTime: 0,
  FuelAmount: 1,
  FuelTotal: 2
} as const
export type BrewingProperty = (typeof BrewingProperty)[keyof typeof BrewingProperty]

/** Standard Bedrock banner pattern codes (open to custom resource pack codes via `string & {}`). */
export const BannerPattern = {
  Base: 'b',
  Border: 'bo',
  Bricks: 'bri',
  Circle: 'mc',
  Creeper: 'cre',
  Cross: 'cr',
  CurlyBorder: 'cbo',
  DiagonalLeft: 'ld',
  DiagonalRight: 'rd',
  DiagonalUpLeft: 'lud',
  DiagonalUpRight: 'rud',
  Flow: 'flw',
  Flower: 'flo',
  Globe: 'glb',
  Gradient: 'gra',
  GradientUp: 'gru',
  Guster: 'gus',
  HalfHorizontal: 'hh',
  HalfHorizontalBottom: 'hhb',
  HalfVertical: 'vh',
  HalfVerticalRight: 'vhr',
  Mojang: 'moj',
  Piglin: 'pig',
  Rhombus: 'mr',
  Skull: 'sku',
  SmallStripes: 'ss',
  SquareBottomLeft: 'bl',
  SquareBottomRight: 'br',
  SquareTopLeft: 'tl',
  SquareTopRight: 'tr',
  StraightCross: 'sc',
  StripeBottom: 'bs',
  StripeCenter: 'cs',
  StripeDownLeft: 'dls',
  StripeDownRight: 'drs',
  StripeLeft: 'ls',
  StripeMiddle: 'ms',
  StripeRight: 'rs',
  StripeTop: 'ts',
  TriangleBottom: 'bt',
  TriangleTop: 'tt',
  TrianglesBottom: 'bts',
  TrianglesTop: 'tts'
} as const
export type VanillaBannerPattern = (typeof BannerPattern)[keyof typeof BannerPattern]
export type BannerPattern = VanillaBannerPattern | (string & {})

/** The enchantments that change how the player moves, by their ids in the NBT of an item. */
export const Enchantment = { DepthStrider: 7, AquaAffinity: 8, Efficiency: 15, Mending: 26, Riptide: 30, SoulSpeed: 36, SwiftSneak: 37 } as const

export const isBlockFace = (value: number): value is BlockFace => Number.isInteger(value) && value >= 0 && value <= 5
export const isBlockLayer = (value: number): value is BlockLayer => value === 0 || value === 1
export const isHotbarSlot = (value: number): value is HotbarSlot => Number.isInteger(value) && value >= 0 && value <= 8
export const isDimension = (value: number): value is Dimension => value === 0 || value === 1 || value === 2
export const isEnchantOffer = (value: number): value is EnchantOffer => value === 0 || value === 1 || value === 2

const DIMENSIONS_BY_NAME: Readonly<Record<string, Dimension>> = {
  overworld: Dimension.Overworld,
  nether: Dimension.Nether,
  end: Dimension.End
}

export function toDimension (value: number | string | undefined, fallback: Dimension = Dimension.Overworld): Dimension {
  if (typeof value === 'number') return isDimension(value) ? value : fallback
  return value === undefined ? fallback : DIMENSIONS_BY_NAME[value] ?? fallback
}

export const toBlockLayer = (value: number | undefined): BlockLayer => value === BlockLayer.Liquid ? BlockLayer.Liquid : BlockLayer.Normal
