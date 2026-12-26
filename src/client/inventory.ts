// What the player has.
import type { Client } from './client.ts'
import type { Item } from '../protocol/items.ts'
import { type Match, type Place, type Stack } from '../state/inventory.ts'

export class Inventory {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  at (place: Place): Item | undefined { return this.client.state.inventory.at(place) }
  /** The player's own items, all or some of them. */
  own (match?: Match): Stack[] { return this.client.state.inventory.own(match) }
  count (match: Match): number { return this.client.state.inventory.count(match) }
  /** Where the player has an item, at least `count` of it. */
  require (match: Match, count?: number): Place { return this.client.state.inventory.require(match, count) }
}
