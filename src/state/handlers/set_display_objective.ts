import type { Handler } from './handler.ts'

/** An objective is shown somewhere, or with an empty name nothing is there any more. */
export const setDisplayObjective: Handler<'set_display_objective'> = ({ scoreboard: { shown } }, packet) => {
  const { display_slot: slot, objective_name: objective, display_name: title, criteria_name: criteria, sort_order: order } = packet
  if (objective) shown.set(slot, { objective, title, criteria, ascending: order === 0 })
  else shown.delete(slot)
}
