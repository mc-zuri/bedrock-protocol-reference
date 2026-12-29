// What can be crafted, and what it takes.
import type { Client } from './client.ts'
import { ActionError } from '../errors.ts'
import { planCraft, recipesFor, type CraftPlan } from '../state/craft-plan.ts'
import type { Match } from '../state/inventory.ts'
import { labelOf } from '../state/match.ts'
import type { Recipe } from '../state/recipes.ts'

/** What is to be crafted, for people. */
export const nameOfCraft = (what: Match | Recipe): string => typeof what === 'object' && !(what instanceof RegExp) ? what.results[0]?.name ?? what.name : labelOf(what)

export class Recipes {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  /** The recipes of a crafting table, or of another `station`, that make an item: the client's choice is the first. */
  for (match: Match, station?: string): Recipe[] { return recipesFor(this.client.state.globals, match, station) }

  /**
   * How to craft so many of an item, besides those that the player has: the steps, with all that has to be crafted before it, and what is
   * `missing`. It does nothing yet: `client.player.craft` does the same steps.
   */
  plan (what: Match | Recipe, count?: number): CraftPlan {
    const { client: { state: { globals, inventory } } } = this
    const plan = planCraft(globals, inventory.own().map(({ item }) => item), what, count)
    if (!plan) throw new ActionError('not_possible', `The server has no recipe for ${nameOfCraft(what)}`)
    return plan
  }
}
