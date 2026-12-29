import { isStore } from '../actions/slots.ts'
import type { Wait } from '../client/waiter.ts'
import { ActionError } from '../errors.ts'
import { itemTest, type Match, type Place, type Stack } from '../state/inventory.ts'
import { OWN, Screen } from './screen.ts'

/** Any screen: a chest, a hopper. */
export class ContainerScreen extends Screen {
  /** What is in it, all or some of it, each with its slot. */
  items (match: Match = () => true): Stack[] {
    const test = itemTest(match)
    return this.places().flatMap(place => { const item = this.at(place); return item && test(item) ? [{ place, item }] : [] })
  }

  /** Puts items of the player into it, and gives how many: just `count`, or an error; without it as many as there is room for. */
  deposit (match: Match, count?: number, limit: Wait = {}): Promise<number> {
    return this.inTurn(limit, wait => this.transfer(this.client.inventory.items(match), this.places(), match, count, wait))
  }

  /** Takes items out of it, and gives how many: just `count`, or an error; without it as many as the player has room for. */
  withdraw (match: Match, count?: number, limit: Wait = {}): Promise<number> {
    return this.inTurn(limit, wait => this.transfer(this.items(match), [...OWN], match, count, wait))
  }

  /** The slots that are for all items: what a horse wears has its own. */
  protected places (): Place[] {
    const { window: { type, equips }, client: { state: { inventory } } } = this
    if (!isStore(type) && !equips) throw new ActionError('not_possible', `The slots of the screen ${type} are not all for the same`)
    return Array.from({ length: inventory.size }, (_, slot) => this.slot(slot)).slice(equips?.length ?? 0)
  }
}
