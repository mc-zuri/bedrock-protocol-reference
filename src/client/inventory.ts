// What the player has.
import { ActionError } from '../errors.ts'
import type { Client } from './client.ts'
import type { Wait } from './waiter.ts'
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

  /** Takes an item into the hand or the off hand, or wears it: `equip('iron_helmet', 'head')`. What was there goes where the item was. While a chest or a workstation is open it is only for the hand. The server may select the slot from before again, when it has just picked something up for the player. */
  equip (match: Match, to: Destination = 'hand', wait?: Wait): Promise<void> { return this.client.turns.take(turn => this.wear(match, to, turn), wait) }

  private async wear (match: Match, to: Destination, wait: Wait): Promise<void> {
    const { interaction, state: { player, inventory } } = this.client
    if (to === 'hand') {
      const bar = this.hotbar(), ready = [player.selected, ...bar.keys()].find(slot => this.own(match).some(({ place }) => this.isAt(place, slot)))
      if (ready !== undefined) {
        interaction.select(ready as HotbarSlot)
        return
      }
      // an empty slot, before one that has something
      const free = this.at(own(player.selected)) ? bar.findIndex(item => !item) : player.selected, slot = (free < 0 ? player.selected : free) as HotbarSlot
      await this.shift(inventory.require(match), own(slot), to, wait)
      interaction.select(slot)
    } else await this.shift(inventory.require(match), this.placeOf(to), to, wait)
  }

  /** Puts what is in a hand, or worn, into an empty slot of the player, and gives that slot; undefined when nothing was there. */
  unequip (from: Destination = 'hand', limit?: Wait): Promise<Place | undefined> {
    return this.client.turns.take(async wait => {
      const place = this.placeOf(from)
      if (!this.at(place)) return undefined
      this.client.state.inventory.requireEmpty()
      return await this.within(from, wait, screen => screen.take(place, wait))
    }, limit)
  }

  /** Throws items away, from as many stacks as it takes: all of them without a count. */
  toss (match: Match, count?: number, wait?: Wait): Promise<void> { return this.client.turns.take(turn => this.throwAway(match, turn, count), wait) }

  private async throwAway (match: Match, wait: Wait, count = this.count(match)): Promise<void> {
    const has = this.count(match)
    if (!has || has < count) throw new ActionError('not_possible', `The player has ${has} ${typeof match === 'string' ? match : 'such items'}, not ${count || 'any'}`)
    await this.within('hand', wait, async screen => {
      let left = count
      for (const { place, item } of this.own(match)) {
        if (!left) break
        const some = Math.min(left, item.count)
        await screen.drop(place, some, wait)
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

  private async shift (from: Place, to: Place, where: Destination, wait: Wait): Promise<void> {
    await this.within(where, wait, screen => this.at(to) ? screen.swap(from, to, wait) : screen.move(from, to, undefined, wait))
  }

  /** The server moves items only while a screen is open: any that is, and it stays so, but armor and the off hand only in the two that show them. */
  private async within<T> (where: Destination, wait: Wait, act: (screen: Screen) => Promise<T>): Promise<T> {
    const { screens, state: { screen: { window } } } = this.client
    if (window) {
      if (where !== 'hand' && window.type !== 'inventory' && window.type !== 'workbench') throw new ActionError('not_possible', `Close the screen ${window.type} first: it has no slot for the ${where}`)
      return await act(screens.open('container'))
    }
    const screen = await screens.showInventory(wait)
    try { return await act(screen) } finally { await screens.leave() }
  }
}
