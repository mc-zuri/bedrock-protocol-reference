// A request in the making.
import { isDeepStrictEqual } from 'node:util'
import { CREATED, emptySlots, OWN, ownStacks, slotKey, type Match, type Place, type Stack } from './inventory.ts'
import type { Item, ItemLike } from './items.ts'
import type { Action, Cause, Request, SlotRef } from './requests.ts'
import type { Context, State } from './state.ts'

/** One request: every action changes the draft's slots, so that the next ones name the stacks as the server will. */
export class Draft {
  readonly id: number
  readonly actions: Action[] = []
  readonly names: string[] = []
  cause?: Cause
  /** What it does to the slots, by `slotKey`. */
  readonly changes = new Map<string, Item | undefined>()
  readonly state: State
  readonly context: Context
  private results: ItemLike[] = []

  constructor (state: State, context: Context) {
    this.id = state.lastRequest - 2
    this.state = state
    this.context = context
  }

  get request (): Request { return { id: this.id, actions: this.actions, names: this.names, cause: this.cause } }

  readonly at = (place: Place): Item | undefined => {
    const key = slotKey(place)
    return this.changes.has(key) ? this.changes.get(key) : this.state.inventory.slots.get(key)
  }

  /** What is in a slot that must not be empty. */
  readonly need = (place: Place): Item => {
    const item = this.at(place)
    if (!item) throw new Error(`${place.container} ${place.slot} is empty`)
    return item
  }

  /** The player's own items as this request leaves them. */
  own (match?: Match): Stack[] { return ownStacks(this.at, match) }

  /** A slot this request has changed has the request's id as its stack id until the server answers. */
  private ref (place: Place): SlotRef {
    return { ...place, stackId: this.changes.has(slotKey(place)) ? this.id : this.state.inventory.at(place)?.stackId ?? 0 }
  }

  private change (place: Place, item: Item | undefined): void {
    this.changes.set(slotKey(place), item && item.count > 0 ? { ...item, stackId: this.id } : undefined)
  }

  private remove (place: Place, count: number): Item {
    const item = this.at(place)
    if (!item || item.count < count) throw new Error(`${place.container} ${place.slot} has ${item ? `${item.count} ${item.name}` : 'nothing'}, not ${count}`)
    this.change(place, { ...item, count: item.count - count })
    return item
  }

  /** Moves items onto an empty slot or the same items; all of them without a count. */
  move (from: Place, to: Place, count = this.at(from)?.count ?? 0): this {
    const source = this.ref(from), destination = this.ref(to)
    const item = this.remove(from, count)
    this.change(to, { ...item, count: (this.at(to)?.count ?? 0) + count })
    this.actions.push({ type: to.container === 'cursor' ? 'take' : 'place', count, source, destination })
    return this
  }

  swap (a: Place, b: Place): this {
    this.actions.push({ type: 'swap', source: this.ref(a), destination: this.ref(b) })
    const [first, second] = [this.at(a), this.at(b)]
    this.change(a, second)
    this.change(b, first)
    return this
  }

  drop (from: Place, count = this.at(from)?.count ?? 0, randomly = false): this {
    this.actions.push({ type: 'drop', count, source: this.ref(from), randomly })
    this.remove(from, count)
    return this
  }

  /** Creative mode, and the payment of a beacon. */
  destroy (from: Place, count = this.at(from)?.count ?? 0): this {
    this.actions.push({ type: 'destroy', count, source: this.ref(from) })
    this.remove(from, count)
    return this
  }

  consume (from: Place, count = 1): this {
    this.actions.push({ type: 'consume', count, source: this.ref(from) })
    this.remove(from, count)
    return this
  }

  /** Starts a craft: the action and the items it makes. `told` is how often the client says that it makes them; 0 is nothing. */
  craft (action: Action, results: ItemLike[], times = 1, told = 1): this {
    this.actions.push(action)
    if (told) this.actions.push({ type: 'results_deprecated', items: results, times: told })
    this.results = results.map(item => ({ ...item, count: item.count * times }))
    return this
  }

  /** Puts the first result of the craft into `to` and the others into the player's slots; the recipe book starts with the last. */
  output (to?: Place, { lastFirst = false } = {}): this {
    const results = [...this.results.entries()]
    for (const [index, told] of lastFirst ? results.reverse() : results) {
      // from 1.26.40 a recipe says the state of a block as its metadata: a dispenser is 3, and 0 in a slot
      const result = told.blockId && this.context.version.resultForm === 'descriptor' ? { ...told, metadata: 0 } : told
      const size = this.context.items.stackSize(result.name)
      let left = result.count, stack = 0 // what is left of all, and of the stack that is being put away
      while (left > 0) {
        if (stack === 0) {
          stack = Math.min(left, size)
          if (results.length > 1) this.actions.push({ type: 'create', result: index })
        }
        const place = (index === 0 && to) || this.roomFor(result)
        const count = place === to ? stack : Math.min(stack, size - (this.at(place)?.count ?? 0))
        // the client names the player's slots so in every craft; the server answers for each name that a request uses
        const destination = this.ref(OWN.test(place.container) ? { container: 'hotbar_and_inventory', slot: place.slot } : place)
        this.change(place, { metadata: 0, ...result, count: count + (this.at(place)?.count ?? 0), stackId: 0 })
        this.actions.push({ type: place.container === 'cursor' ? 'take' : 'place', count, source: { ...CREATED, stackId: this.id }, destination })
        left -= count
        stack -= count
      }
    }
    return this
  }

  /** A slot with the same item that is not full, or an empty one. */
  private roomFor (item: ItemLike): Place {
    const same = (i: Item) => i.name === item.name && i.metadata === (item.metadata ?? 0) && isDeepStrictEqual(i.nbt, item.nbt) && i.count < this.context.items.stackSize(item.name)
    const [stack] = this.own(same)
    const place = stack?.place ?? emptySlots(this.at)[0]
    if (!place) throw new Error('The inventory is full')
    return place
  }
}
