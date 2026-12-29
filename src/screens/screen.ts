import { draftOf, type ActionArgs, type ActionName } from '../actions/index.ts'
import { transfers } from '../actions/transfer.ts'
import { ActionError } from '../errors.ts'
import type { PlayerSlot } from '../protocol/enums.ts'
import type { Client } from '../client/client.ts'
import type { Wait } from '../client/waiter.ts'
import type { Item } from '../protocol/items.ts'
import type { Response } from '../protocol/requests.ts'
import { own, slotKey, type Match, type Place, type Stack } from '../state/inventory.ts'
import { sameItem, type Draft } from '../state/draft.ts'
import { labelOf } from '../state/match.ts'
import type { Window } from '../state/screen.ts'
import type { ClientState } from '../state/state.ts'

/** The player's own slots. */
export const OWN: readonly Place[] = Array.from({ length: 36 }, (_, slot) => own(slot as PlayerSlot))

/** An open screen: moves items between any two of its slots and the player's. */
export class Screen {
  readonly client: Client
  readonly window: Window

  constructor (client: Client, window: Window) {
    this.client = client
    this.window = window
  }

  /** A slot of a chest and the like, from 0 on. */
  slot (slot: number): Place { return this.client.pointer.open(slot) }

  at (place: Place): Item | undefined { return this.client.inventory.at(place) }

  move (from: Place, to: Place, count?: number, wait?: Wait): Promise<Response> { return this.act('move', { from, to, count }, wait) }
  swap (from: Place, to: Place, wait?: Wait): Promise<Response> { return this.act('swap', { from, to }, wait) }
  drop (from: Place, count?: number, wait?: Wait): Promise<Response> { return this.act('drop', { from, count }, wait) }

  /** Moves items of the player into a slot, from as many stacks as it takes, and gives how many: just `count`, or an error; without it as many as go in. */
  put (match: Match, to: Place, count?: number, limit: Wait = {}): Promise<number> {
    return this.inTurn(limit, async wait => {
      const stacks = this.client.inventory.items(match).filter(({ place }) => slotKey(place) !== slotKey(to)), there = this.at(to)
      if (!stacks.length) throw new ActionError('not_possible', `The player has no ${labelOf(match)}`)
      if (there && !stacks.some(({ item }) => sameItem(there, item))) throw new ActionError('not_possible', `There is ${there.count} ${there.name} in ${to.container} ${to.slot}`)
      return await this.transfer(stacks, [to], match, count, wait)
    })
  }

  /** Moves what is in a slot to the player: just `count`, or all. Gives what it was, and the slot where it is now: the first, when it has gone into several. */
  take (from: Place, count?: number, limit: Wait = {}): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      const item = this.at(from), slots = OWN.filter(place => slotKey(place) !== slotKey(from))
      if (!item) throw new ActionError('not_possible', `There is nothing in ${from.container} ${from.slot}`)
      let place: Place | undefined
      const taken = await this.transfer([{ place: from, item }], slots, item.name, count ?? item.count, wait, to => { place ??= to })
      return { place: place!, item: { ...this.at(place!)!, count: taken } }
    })
  }

  /** Does one of the actions of src/actions. */
  act<Name extends ActionName> (name: Name, args: ActionArgs<Name>, wait?: Wait): Promise<Response> { return this.request(state => draftOf(name, args, state), wait) }

  /** Only while it is open: the server would take the slots for those of another screen. */
  private request (make: (state: ClientState) => Draft, wait: Wait | undefined): Promise<Response> {
    const { client, window } = this, { state } = client
    return client.stacks.request(() => {
      if (state.screen.window !== window) throw new ActionError('not_possible', `The screen ${window.type} is closed`)
      return make(state)
    }, wait)
  }

  /** Closes it, and gives back what is in its slots and on the cursor. */
  close (limit: Wait = {}): Promise<void> {
    // another one may be open when it is its turn
    return this.inTurn(limit, async wait => { if (this.client.state.screen.window === this.window) await this.client.internals.screens.leave(wait) })
  }

  /** What takes more than one request goes in its turn. */
  protected inTurn<T> (limit: Wait, act: (wait: Wait) => Promise<T>): Promise<T> { return this.client.internals.turns.take(act, limit) }

  /** Moves items from some slots to others, and gives how many. */
  protected async transfer (stacks: Stack[], slots: Place[], match: Match, count: number | undefined, wait: Wait, moved?: (to: Place) => void): Promise<number> {
    const has = stacks.reduce((sum, { item }) => sum + item.count, 0)
    if (count !== undefined && has < count) throw new ActionError('not_possible', `There are ${has} ${labelOf(match)}, not ${count}`)
    const moves = transfers(stacks, slots, place => this.at(place), this.client.state.globals.items, count), all = moves.reduce((sum, move) => sum + move.count, 0)
    if (count !== undefined && all < count) throw new ActionError('not_possible', `There is room for ${all} ${labelOf(match)}, not for ${count}`)
    for (const move of moves) {
      await this.move(move.from, move.to, move.count, wait)
      moved?.(move.to)
    }
    return all
  }

  /** Does something with an empty slot of the player, and gives what is there then. */
  protected async toEmpty (act: (to: Place) => Promise<unknown>): Promise<Stack> {
    const to = this.client.state.inventory.requireEmpty()
    await act(to)
    return { place: to, item: this.at(to)! }
  }
}
