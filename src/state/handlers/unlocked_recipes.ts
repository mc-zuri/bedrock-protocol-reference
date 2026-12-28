import type { Handler } from './handler.ts'

/** The recipes that the player has found, by the names of crafting_data. A server that never says so has none locked. */
export const unlockedRecipes: Handler<'unlocked_recipes'> = ({ globals }, { unlock_type: type, recipes }) => {
  if (type === 'empty') return
  const unlocked = globals.unlocked ??= new Set()
  if (type === 'remove_all_unlocked') unlocked.clear()
  for (const name of recipes) {
    if (type === 'remove_unlocked') unlocked.delete(name)
    else unlocked.add(name)
  }
}
