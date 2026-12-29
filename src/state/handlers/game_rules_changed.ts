import { letRun } from '../environment.ts'
import type { Handler } from './handler.ts'

/** The rules by their names in lower case: before 1.21 the server writes them so. */
export const gameRulesChanged: Handler<'game_rules_changed'> = ({ environment, globals, player }, { rules }) => {
  for (const { name, value } of rules) globals.rules.set(name.toLowerCase(), value)
  const runs = globals.rules.get('dodaylightcycle') !== false
  if (runs !== environment.runs) letRun(environment, runs, player.tick)
}
