import type { Handler } from './handler.ts'

/** The rules by their names in lower case: before 1.21 the server writes them so. */
export const gameRulesChanged: Handler<'game_rules_changed'> = ({ globals }, { rules }) => {
  for (const { name, value } of rules) globals.rules.set(name.toLowerCase(), value)
}
