// Protocol & wire API: packets, schemas, version capabilities, items, requests, codecs, and enums.
export * as codecs from './codecs/index.ts'
export { AREA_OF, SCREEN_AREA, type Area, type WindowArea } from './containers.ts'
export {
  AIR_FACE, BannerPattern, BeaconEffect, BlockFace, BlockLayer, BrewingProperty, Dimension, EnchantOffer, FurnaceProperty, LoadingScreenType,
  isBlockFace, isBlockLayer, isDimension, isEnchantOffer, isHotbarSlot, toBlockLayer, toDimension,
  type BeaconPrimaryEffect, type BeaconSecondaryEffect, type BrewingBottleCount, type ClickFace, type HotbarSlot, type MainInventorySlot, type PlayerSlot, type VanillaBannerPattern
} from './enums.ts'
export { fullName, ItemCodec, shortName, type Context, type Ingredient, type Item, type ItemLike, type PacketItem } from './items.ts'
export type { ContainerName, Element, GameMode, MCProtocol, Merged, NBT, PacketsIn, PacketsOut, PacketsSent, Tag, Vec3, WindowId, WindowType } from './packets.ts'
export { readRequests, readResponses, writeRequests, type Action, type Cause, type Request, type Response, type ResponseSlot, type SlotRef } from './requests.ts'
export { ItemStackResult, resultName } from './results.ts'
export { enumOf, findField, isObject, schemaOf, uses, type Json, type Schema } from './schema.ts'
export { versionInfo, type ItemForm, type VersionInfo } from './version-info.ts'
export { isBedrockVersion, VERSIONS, type BedrockVersion } from './versions.ts'
export { Wire, type AnyPacket, type PacketIn, type PacketOut } from './wire.ts'
