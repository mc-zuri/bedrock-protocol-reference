// Public automation client API: high-level client, screens, inventory helpers, clock, errors, and domain enums.
// For low-level protocol/wire tools import 'bedrock-protocol-reference/protocol'; for pure state/handlers import 'bedrock-protocol-reference/state'.
export { Client, type ClientLimits, type ClientOptions, type System } from './client/client.ts'
export { ManualClock, RealClock, TimeoutError, type Clock } from './client/clock.ts'
export type { Connection, ConnectionOptions } from './client/connection.ts'
export type { Input } from './client/input.ts'
export { RequestError } from './client/stack-requests.ts'
export type { PhysicsEngine } from './physics/types.ts'
export { SwingSource } from './protocol/codecs/animate.ts'
export type { AuthInputPhysics, InputSnapshot } from './protocol/codecs/player_auth_input.ts'
export {
  BannerPattern, BeaconEffect, BlockFace, BlockLayer, BrewingProperty, Dimension, EnchantOffer, FurnaceProperty,
  type BeaconPrimaryEffect, type BeaconSecondaryEffect, type BrewingBottleCount, type HotbarSlot, type MainInventorySlot, type PlayerSlot, type VanillaBannerPattern
} from './protocol/enums.ts'
export type { Item } from './protocol/items.ts'
export type { Vec3 } from './protocol/packets.ts'
export { ItemStackResult, resultName } from './protocol/results.ts'
export { isBedrockVersion, VERSIONS, type BedrockVersion } from './protocol/versions.ts'
export type { ScreenKind, ScreenOf } from './screens/index.ts'
export { ControlKey, type CameraState, type HeldKeys, type InputState, type LatchedInput } from './state/input.ts'
export { CURSOR, OFFHAND, own, type Match, type Place, type Stack } from './state/inventory.ts'
export { EYE_HEIGHT, type ActiveEffect, type MovementAuthority } from './state/player.ts'
export type { Recipe } from './state/recipes.ts'
