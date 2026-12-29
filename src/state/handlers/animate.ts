import type { Handler } from './handler.ts'
import { getUp, saysUp } from '../bed.ts'

/** Somebody wakes up. The player says each time that it has, also when it was up already. */
export const animate: Handler<'animate'> = (state, { action_id: action, runtime_entity_id: id }) => {
  if (action !== 'wake_up' || BigInt(id) !== state.player.entityId) return
  state.player.asleep = false
  getUp(state)
  saysUp(state)
}
