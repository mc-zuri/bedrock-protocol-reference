// What the player has.
import type { Client } from './client.ts'
import type { Item } from '../protocol/items.ts'
import type { Match, Place, Stack } from '../state/inventory.ts'

export class Inventory {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  /** What is in a slot: `at(own(0))`, `at(OFFHAND)`. */
  at (place: Place): Item | undefined { return this.client.state.inventory.at(place) }
  /** The player's own items, all or some of them, each with its slot. */
  items (match?: Match): Stack[] { return this.client.state.inventory.own(match) }
  count (match: Match): number { return this.client.state.inventory.count(match) }
  /** The first stack of an item that has at least `count` of it. */
  find (match: Match, count = 1): Stack | undefined { return this.items(match).find(({ item }) => item.count >= count) }
  /** The same, and an error when the player has none. */
  require (match: Match, count?: number): Stack {
    const place = this.client.state.inventory.require(match, count)
    return { place, item: this.at(place)! }
  }
}
