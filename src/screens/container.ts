import { isStore } from '../actions/slots.ts'
import { transfers } from '../actions/transfer.ts'
import type { Wait } from '../client/waiter.ts'
import { ActionError } from '../errors.ts'
import type { PlayerSlot } from '../protocol/enums.ts'
import { itemTest, own, type Match, type Place, type Stack } from '../state/inventory.ts'
import { labelOf } from '../state/match.ts'
import { Screen } from './screen.ts'

/** Any screen: a chest, a hopper, a horse. */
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
    return this.inTurn(limit, wait => this.transfer(this.items(match), Array.from({ length: 36 }, (_, slot) => own(slot as PlayerSlot)), match, count, wait))
  }

  private places (): Place[] {
    const { window: { type }, client: { state: { inventory } } } = this
    if (!isStore(type)) throw new ActionError('not_possible', `The slots of the screen ${type} are not all for the same`)
    return Array.from({ length: inventory.size }, (_, slot) => this.slot(slot))
  }

  private async transfer (stacks: Stack[], slots: Place[], match: Match, count: number | undefined, wait: Wait): Promise<number> {
    const has = stacks.reduce((sum, { item }) => sum + item.count, 0)
    if (count !== undefined && has < count) throw new ActionError('not_possible', `There are ${has} ${labelOf(match)}, not ${count}`)
    const moves = transfers(stacks, slots, place => this.at(place), this.client.state.globals.items, count), all = moves.reduce((sum, move) => sum + move.count, 0)
    if (count !== undefined && all < count) throw new ActionError('not_possible', `There is room for ${all} ${labelOf(match)}, not for ${count}`)
    for (const move of moves) await this.move(move.from, move.to, move.count, wait)
    return all
  }
}
