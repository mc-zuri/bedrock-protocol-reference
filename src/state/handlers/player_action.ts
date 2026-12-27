import type { Handler } from './handler.ts'

export const playerAction: Handler<'player_action'> = ({ player: { travel } }, { action }) => {
  if (travel && action === 'dimension_change_ack') travel.arrived = true
}
