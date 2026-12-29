// What the player has.
import type { Client } from './client.ts'
import type { Item } from '../protocol/items.ts'
import type { HotbarSlot, PlayerSlot } from '../protocol/enums.ts'
import type { Screen } from '../screens/screen.ts'
import { OFFHAND, own, type Match, type Place, type Stack } from '../state/inventory.ts'

const WORN = ['head', 'torso', 'legs', 'feet'] as const
/** Where an item is of use: in a hand, or worn. */
export type Destination = 'hand' | 'offhand' | typeof WORN[number]

export class Inventory {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  at (place: Place): Item | undefined { return this.client.state.inventory.at(place) }
  /** The player's own items, all or some of them. */
  own (match?: Match): Stack[] { return this.client.state.inventory.own(match) }
  count (match: Match): number { return this.client.state.inventory.count(match) }
  /** Where the player has an item, at least `count` of it. */
  require (match: Match, count?: number): Place { return this.client.state.inventory.require(match, count) }

  /** Takes an item into the hand or the off hand, or wears it: `equip('iron_helmet', 'head')`. What was there goes where the item was. The server may select the slot from before again, when it has just picked something up for the player. */
  async equip (match: Match, to: Destination = 'hand'): Promise<void> {
    const { interaction, state: { player, inventory } } = this.client
    if (to === 'hand') {
      const bar = this.hotbar(), ready = [player.selected, ...bar.keys()].find(slot => this.own(match).some(({ place }) => this.isAt(place, slot)))
      if (ready !== undefined) {
        interaction.select(ready as HotbarSlot)
        return
      }
      // an empty slot, before one that has something
      const free = this.at(own(player.selected)) ? bar.findIndex(item => !item) : player.selected, slot = (free < 0 ? player.selected : free) as HotbarSlot
      await this.shift(inventory.require(match), own(slot))
      interaction.select(slot)
    } else await this.shift(inventory.require(match), this.placeOf(to))
  }

  /** Puts what is in a hand, or worn, into an empty slot of the player, and gives that slot; undefined when nothing was there. */
  async unequip (from: Destination = 'hand'): Promise<Place | undefined> {
    const place = this.placeOf(from)
    if (!this.at(place)) return undefined
    this.client.state.inventory.requireEmpty()
    return await this.within(screen => screen.take(place))
  }

  /** Throws items away, from as many stacks as it takes: all of them without a count. */
  async toss (match: Match, count = this.count(match)): Promise<void> {
    const has = this.count(match)
    if (!has || has < count) throw new Error(`The player has ${has} ${typeof match === 'string' ? match : 'such items'}, not ${count || 'any'}`)
    await this.within(async screen => {
      let left = count
      for (const { place, item } of this.own(match)) {
        if (!left) break
        const some = Math.min(left, item.count)
        await screen.drop(place, some)
        left -= some
      }
    })
  }

  private hotbar (): Array<Item | undefined> { return Array.from({ length: 9 }, (_, slot) => this.at(own(slot as PlayerSlot))) }
  private isAt ({ container, slot }: Place, at: number): boolean { return container === 'hotbar' && slot === at }

  private placeOf (to: Destination): Place {
    if (to === 'hand') return own(this.client.state.player.selected)
    return to === 'offhand' ? OFFHAND : { container: 'armor', slot: WORN.indexOf(to) }
  }

  private async shift (from: Place, to: Place): Promise<void> {
    await this.within(screen => this.at(to) ? screen.swap(from, to) : screen.move(from, to))
  }

  /** The server moves items only while a screen is open. */
  private async within<T> (act: (screen: Screen) => Promise<T>): Promise<T> {
    const screen = await this.client.openInventory()
    try { return await act(screen) } finally { await screen.close() }
  }
}
