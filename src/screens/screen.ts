import { draftOf, type ActionArgs, type ActionName } from '../actions/index.ts'
import type { Client } from '../client/client.ts'
import type { Item } from '../protocol/items.ts'
import type { Response } from '../protocol/requests.ts'
import type { Match, Place } from '../state/inventory.ts'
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

  at (place: Place): Item | undefined { return this.client.inventory.at(place) }

  move (from: Place, to: Place, count?: number): Promise<Response> { return this.act('move', { from, to, count }) }
  swap (from: Place, to: Place): Promise<Response> { return this.act('swap', { from, to }) }
  drop (from: Place, count?: number): Promise<Response> { return this.act('drop', { from, count }) }

  /** Moves an item of the player into a slot of the screen. */
  put (match: Match, to: Place, count?: number): Promise<Response> {
    return this.request(state => draftOf('move', { from: state.inventory.require(match, count), to, count }, state))
  }

  /** Moves everything in a slot to an empty slot of the player, and gives that slot. */
  take (from: Place): Promise<Place> { return this.toEmpty(to => this.move(from, to)) }

  /** Does one of the actions of src/actions. */
  act<Name extends ActionName> (name: Name, args: ActionArgs<Name>): Promise<Response> { return this.request(state => draftOf(name, args, state)) }

  /** Only while it is open: the server would take the slots for those of another screen. */
  private request (make: (state: ClientState) => Draft): Promise<Response> {
    const { client, window } = this, { state } = client
    return client.stacks.request(() => {
      if (state.screen.window !== window) throw new Error(`The screen ${window.type} is closed`)
      return make(state)
    })
  }

  /** Closes it, and gives back what is in its slots and on the cursor. */
  async close (): Promise<void> { if (this.client.state.screen.window === this.window) await this.client.screens.close() }

  /** Does something with an empty slot of the player, and gives that slot. */
  protected async toEmpty (act: (to: Place) => Promise<unknown>): Promise<Place> {
    const to = this.client.state.inventory.requireEmpty()
    await act(to)
    return to
  }
}
