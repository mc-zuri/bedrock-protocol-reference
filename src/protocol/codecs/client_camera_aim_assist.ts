import type { Context } from '../items.ts'
import type { PacketsOut } from '../packets.ts'

/** From 1.21.70: clears camera aim assist during the spawn handshake, and after each teleport. */
export const clearAimAssist = ({ version }: Pick<Context, 'version'>, allows = false): PacketsOut['client_camera_aim_assist'] | undefined =>
  version.aimAssist ? { preset_id: '', action: 'clear', allow_aim_assist: allows } : undefined
