import { isHotbarSlot } from '../../protocol/enums.ts'
import type { Handler } from './handler.ts'

/** Server tells the player which hotbar slot to select. */
export const playerHotbar: Handler<'player_hotbar'> = ({ player }, packet) => {
  if (packet.select_slot && isHotbarSlot(packet.selected_slot)) player.selected = packet.selected_slot
}
