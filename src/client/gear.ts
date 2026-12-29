// Takes items into the hands, wears them and throws them away.
import { ActionError } from '../errors.ts'
import type { Client } from './client.ts'
import type { Wait } from './waiter.ts'
import type { HotbarSlot, PlayerSlot } from '../protocol/enums.ts'
import type { Item } from '../protocol/items.ts'
import type { Screen } from '../screens/screen.ts'
import { OFFHAND, own, type Match, type Place, type Stack } from '../state/inventory.ts'
import { labelOf } from '../state/match.ts'
import type { EquipmentSlot } from '../state/state.ts'

const WORN = ['head', 'chest', 'legs', 'feet'] as const

/** The slot for what is held or worn. */
export function placeOf (selected: HotbarSlot, slot: EquipmentSlot): Place {
  if (slot === 'mainhand') return own(selected)
  return slot === 'offhand' ? OFFHAND : { container: 'armor', slot: WORN.indexOf(slot) }
}

export class Gear {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  private at (place: Place): Item | undefined { return this.client.state.inventory.at(place) }

  async wear (match: Match, to: EquipmentSlot, wait: Wait): Promise<void> {
    const { internals: { interaction }, state: { player, inventory } } = this.client
    if (to === 'mainhand') {
      const bar = this.hotbar(), ready = [player.selected, ...bar.keys()].find(slot => inventory.own(match).some(({ place }) => this.isAt(place, slot)))
      if (ready !== undefined) {
        interaction.select(ready as HotbarSlot)
        return
      }
      // an empty slot, before one that has something
      const free = this.at(own(player.selected)) ? bar.findIndex(item => !item) : player.selected, slot = (free < 0 ? player.selected : free) as HotbarSlot
      await this.shift(inventory.require(match), own(slot), to, wait)
      interaction.select(slot)
    } else await this.shift(inventory.require(match), placeOf(player.selected, to), to, wait)
  }

  /** Puts what is there into an empty slot of the player. */
  async takeOff (from: EquipmentSlot, wait: Wait): Promise<Stack | undefined> {
    const place = placeOf(this.client.state.player.selected, from)
    if (!this.at(place)) return undefined
    const to = this.client.state.inventory.requireEmpty()
    await this.within(from, wait, screen => screen.move(place, to, undefined, wait))
    return { place: to, item: this.at(to)! }
  }

  async throwAway (match: Match, wait: Wait, count = this.client.state.inventory.count(match)): Promise<void> {
    const { inventory } = this.client.state, has = inventory.count(match)
    if (!has || has < count) throw new ActionError('not_possible', `The player has ${has} ${labelOf(match)}, not ${count || 'any'}`)
    await this.within('mainhand', wait, async screen => {
      let left = count
      for (const { place, item } of inventory.own(match)) {
        if (!left) break
        const some = Math.min(left, item.count)
        await screen.drop(place, some, wait)
        left -= some
      }
    })
  }

  private hotbar (): Array<Item | undefined> { return Array.from({ length: 9 }, (_, slot) => this.at(own(slot as PlayerSlot))) }
  private isAt ({ container, slot }: Place, at: number): boolean { return container === 'hotbar' && slot === at }

  private async shift (from: Place, to: Place, where: EquipmentSlot, wait: Wait): Promise<void> {
    await this.within(where, wait, screen => this.at(to) ? screen.swap(from, to, wait) : screen.move(from, to, undefined, wait))
  }

  /** The server moves items only while a screen is open: any that is, and it stays so, but armor and the off hand only in the two that show them. */
  private async within<T> (where: EquipmentSlot, wait: Wait, act: (screen: Screen) => Promise<T>): Promise<T> {
    const { internals: { screens }, state: { screen: { window } } } = this.client
    if (window) {
      if (where !== 'mainhand' && window.type !== 'inventory' && window.type !== 'workbench') throw new ActionError('not_possible', `Close the screen ${window.type} first: it has no slot for the ${where}`)
      return await act(this.client.screen('container'))
    }
    const screen = await screens.showInventory(wait)
    try { return await act(screen) } finally { await screens.leave() }
  }
}
