import type { PacketsOut } from '../packets.ts'

export const SwingSource = {
  None: 'none',
  Build: 'build',
  Mine: 'mine',
  Interact: 'interact',
  Attack: 'attack',
  UseItem: 'useitem',
  ThrowItem: 'throwitem',
  DropItem: 'dropitem',
  Event: 'event'
} as const
export type SwingSource = (typeof SwingSource)[keyof typeof SwingSource]

/** Swings the player's arm when interacting with or breaking a block. */
export const swingArm = (entityId: bigint, source: SwingSource = SwingSource.Interact): PacketsOut['animate'] => ({
  action_id: 'swing_arm',
  runtime_entity_id: entityId,
  data: 0,
  has_swing_source: true,
  swing_source: source,
  hand: 'main_hand'
})
