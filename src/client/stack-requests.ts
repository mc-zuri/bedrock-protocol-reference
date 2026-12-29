// Item stack requests: they go one after the other, as the next one needs the stack ids of the answer before it.
import { draftOf, type ActionArgs, type ActionName } from '../actions/index.ts'
import { ActionError } from '../errors.ts'
import type { Client } from './client.ts'
import { stoppedBy, type Wait } from './waiter.ts'
import { craftingEvent } from '../protocol/codecs/crafting_event.ts'
import { itemStackRequest } from '../protocol/codecs/item_stack_request.ts'
import type { Response } from '../protocol/requests.ts'
import { ItemStackResult, resultName } from '../protocol/results.ts'
import type { Item } from '../protocol/items.ts'
import { accept, Draft } from '../state/draft.ts'
import { slotKey, type Place } from '../state/inventory.ts'
import { wearOf, worn } from '../state/use-item.ts'
import { inHand } from '../state/using.ts'

export class RequestError extends ActionError {
  readonly status: number

  constructor (status: number, draft: Draft) {
    super('refused', `The server refused ${typesOf(draft)}: ${resultName(status)}`)
    this.status = status
  }
}

const typesOf = (draft: Draft) => draft.actions.map(a => a.type).join(', ')

export class StackRequests {
  private readonly client: Client
  private turn: Promise<unknown> = Promise.resolve()
  /** What is done before the server has answered, by request id, and what was in the slots before. */
  private readonly guesses = new Map<number, { draft: Draft, before: Array<[string, Item | undefined]> }>()

  /** The request that `request` waits for. */
  private readonly asked = new Map<number, Draft>()

  /** What is to go in the packet of the frame. */
  private frame: Draft[] | undefined

  constructor (client: Client) {
    this.client = client
    client.internals.stacks = { wear: () => this.wear(), settle: () => { this.settle() } }
  }

  /**
   * Sends one request and waits for the answer. `make` sees the state after the request before it. The inventory changes when
   * the server has accepted. The signal keeps it from being sent; the answer to one that is sent is always waited for, as the slots go by it.
   */
  request (make: () => Draft, { ticks, signal }: Wait = {}): Promise<Response> {
    const run = async (): Promise<Response> => {
      if (signal?.aborted) throw stoppedBy(signal, 'the request before it')
      const { state } = this.client, { requests } = state
      const draft = make()
      this.send(draft)
      this.asked.set(draft.id, draft)
      requests.last = draft.id
      const response = await this.client.until(() => requests.responses.get(draft.id), `the answer to ${typesOf(draft)}`, { ticks })
      requests.responses.delete(draft.id)
      if (response.status !== ItemStackResult.Success) throw new RequestError(response.status, draft)
      return response
    }
    const result = this.turn.then(run)
    this.turn = result.catch(() => {})
    return result
  }

  /**
   * Sends requests in one packet and does not wait, as the vanilla client does what the mouse asks for: the inventory changes at once, and
   * goes back if the server refuses. Each one sees what the one before it has done; one without an action is left out.
   */
  predict (...makes: Array<() => Draft>): void {
    const { inventory } = this.client.state, drafts: Draft[] = []
    try {
      for (const make of makes) {
        const draft = make()
        if (!draft.actions.length) continue
        drafts.push(draft)
        this.guess(draft)
        for (const [key, item] of draft.changes) if (!item) inventory.emptied.set(key, draft.id)
      }
    } finally {
      // what is done is done, also when the next one can not be
      if (this.frame) this.frame.push(...drafts)
      else this.sendAll(drafts)
    }
  }

  private sendAll ([first, ...more]: Draft[]): void { if (first) this.send(first, ...more) }

  /** What the mouse does in one frame goes in one packet, such as a fast drag over two slots. */
  together (does: () => void): void {
    const frame: Draft[] = this.frame = []
    try { does() } finally {
      this.frame = undefined
      this.sendAll(frame)
    }
  }

  private guess (draft: Draft): void {
    const { inventory, requests } = this.client.state
    requests.last = draft.id
    this.guesses.set(draft.id, { draft, before: [...draft.changes.keys()].map(key => [key, inventory.slots.get(key)]) })
    inventory.apply(draft.changes)
  }

  /** The tool in the hand has broken a block. The request for its wear goes with the input. */
  private wear (): Draft | undefined {
    const { state } = this.client, tool = inHand(state), by = tool ? wearOf(tool) : 0
    if (!tool || !by) return undefined
    const draft = new Draft(state).mine(state.player.selected, worn(tool, by))
    this.guess(draft)
    return draft
  }

  private send (...drafts: [Draft, ...Draft[]]): void {
    const { client, client: { state: { globals: { version, items, recipes }, screen } } } = this
    if (version.craftingEvent) {
      for (const { actions } of drafts) {
        const craft = actions.find(({ type }) => type === 'craft_recipe' || type === 'craft_recipe_auto'), made = actions.find(({ type }) => type === 'results_deprecated')
        const recipe = craft && 'recipe' in craft && recipes.find(({ id }) => id === craft.recipe), [result] = made && 'items' in made ? made.items : []
        if (recipe && recipe.uuid && (recipe.station === 'crafting_table' || recipe.kind === 'multi') && result && made && 'times' in made) {
          client.send('crafting_event', craftingEvent(items, recipe.uuid, { ...result, count: result.count * made.times }, screen.window?.type === 'workbench'))
        }
      }
    }
    client.send('item_stack_request', itemStackRequest(...drafts))
  }

  /** Whether the server has yet to answer what `predict` has done to a slot. */
  isOpen (place: Place): boolean { return [...this.guesses.values()].some(({ draft }) => draft.changes.has(slotKey(place))) }

  /** Takes the answers. What the server says of the slots after one is newer. */
  private settle (): void {
    const { state, state: { inventory, requests: { responses } } } = this.client
    for (const [id, draft] of this.asked) {
      const response = responses.get(id)
      if (!response) continue
      this.asked.delete(id)
      accept(state, draft, response)
    }
    for (const [id, { before }] of this.guesses) {
      const response = responses.get(id)
      if (!response) continue
      this.guesses.delete(id)
      responses.delete(id)
      for (const [key, by] of inventory.emptied) if (by === id) inventory.emptied.delete(key)
      if (response.status === ItemStackResult.Success && response.slots.length) inventory.confirm(response)
      else {
        for (const [key, item] of before) {
          // what a later request has changed since goes back to this when that one is refused too
          const later = [...this.guesses.values()].flatMap(guess => guess.before).find(([at]) => at === key)
          if (later) later[1] = item
          else inventory.apply([[key, item]])
        }
      }
    }
  }

  /** Does one of the actions of src/actions. */
  act<Name extends ActionName> (name: Name, args: ActionArgs<Name>, wait?: Wait): Promise<Response> { return this.request(() => draftOf(name, args, this.client.state), wait) }
}
