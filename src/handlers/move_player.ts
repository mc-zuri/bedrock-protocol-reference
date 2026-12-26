import type { Handler } from './handler.ts'

export const movePlayer: Handler<'move_player'> = (packet, state) => {
  if (BigInt(packet.runtime_id) !== state.entityId) return
  state.position = packet.position
  state.teleported = true
}
