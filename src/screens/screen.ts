import { draftOf, type ActionArgs, type ActionName } from '../actions/index.ts'
import { ActionError } from '../errors.ts'
import type { Client } from '../client/client.ts'
import type { Wait } from '../client/waiter.ts'
import type { Item } from '../protocol/items.ts'
import type { Response } from '../protocol/requests.ts'
import type { Match, Place, Stack } from '../state/inventory.ts'
import type { Draft } from '../state/draft.ts'
import type { Window } from '../state/screen.ts'
import type { ClientState } from '../state/state.ts'

/** An open screen: moves items between any two of its slots and the player's. A chest needs no more than this. */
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

  /** Moves an item of the player into a slot of the screen. */
  put (match: Match, to: Place, count?: number, wait?: Wait): Promise<Response> {
    return this.request(state => draftOf('move', { from: state.inventory.require(match, count), to, count }, state), wait)
  }

  /** Moves everything in a slot to an empty slot of the player, and gives what is there then. */
  take (from: Place, wait?: Wait): Promise<Stack> { return this.toEmpty(to => this.move(from, to, undefined, wait)) }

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

  /** Does something with an empty slot of the player, and gives what is there then. */
  protected async toEmpty (act: (to: Place) => Promise<unknown>): Promise<Stack> {
    const to = this.client.state.inventory.requireEmpty()
    await act(to)
    return { place: to, item: this.at(to)! }
  }
}
