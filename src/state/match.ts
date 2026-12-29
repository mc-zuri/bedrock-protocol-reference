// Which ones are meant: of items, blocks and entities.
import { shortName } from '../protocol/items.ts'

/** By a name ("stick", or "minecraft:stick"), an expression for the name, or a test. */
export type MatchOf<T> = string | RegExp | ((one: T) => boolean)

export function matcher<T> (match: MatchOf<T>, nameOf: (one: T) => string): (one: T) => boolean {
  if (typeof match === 'function') return match
  if (typeof match !== 'string') return one => nameOf(one).search(match) >= 0
  const name = shortName(match)
  return one => nameOf(one) === name
}

/** What an error calls them. */
export const labelOf = (match: string | RegExp | ((one: never) => boolean)): string => typeof match === 'function' ? 'such item' : String(match)
