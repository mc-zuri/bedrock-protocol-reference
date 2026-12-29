import type { Handler } from './handler.ts'

export const removeObjective: Handler<'remove_objective'> = ({ scoreboard: { shown, scores } }, { objective_name: name }) => {
  scores.delete(name)
  for (const [slot, { objective }] of shown) if (objective === name) shown.delete(slot)
}
