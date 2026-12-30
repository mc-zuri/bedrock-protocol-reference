// A request in the making.
import { ActionError } from '../errors.ts'
import { isDeepStrictEqual } from 'node:util'
import { isSameKind, type Item, type ItemLike } from '../protocol/items.ts'
import { numberIn } from '../protocol/nbt.ts'
import type { Action, Cause, Request, Response, SlotRef } from '../protocol/requests.ts'
import { ItemStackResult } from '../protocol/results.ts'
import type { VersionInfo } from '../protocol/version-info.ts'
import { CREATED, emptySlots, isOwn, ownStacks, slotKey, type Match, type Place, type Stack } from './inventory.ts'
import type { ClientState } from './state.ts'

/** Whether two stacks can be one. */
export const sameItem = (a: Item, b: ItemLike): boolean =>
  isSameKind(a, b) && isDeepStrictEqual(a.nbt?.value ?? {}, b.nbt?.value ?? {})

/** A result as it is in a slot: from 1.26.40 a recipe says the state of a block as its metadata: a dispenser is 3, and 0 in a slot. */
export const inSlot = <T extends ItemLike>(result: T, { resultForm }: Pick<VersionInfo, 'resultForm'>): T => result.blockId && resultForm === 'descriptor' ? { ...result, metadata: 0 } : result

/** One request: every action changes the draft's slots, so that the next ones name the stacks as the server will. */
export class Draft {
  readonly id: number
  readonly actions: Action[] = []
  readonly names: string[] = []
  cause?: Cause
  /** What it does to the slots, by `slotKey`. */
  readonly changes = new Map<string, Item | undefined>()
  readonly state: ClientState
  private results: ItemLike[] = []

  constructor (state: ClientState) {
    this.id = state.requests.last - 2
    this.state = state
  }

  /** What the craft makes. */
  get made (): readonly ItemLike[] { return this.results }

  get request (): Request { return { id: this.id, actions: this.actions, names: this.names, cause: this.cause } }

  readonly at = (place: Place): Item | undefined => {
    const key = slotKey(place)
    return this.changes.has(key) ? this.changes.get(key) : this.state.inventory.slots.get(key)
  }

  /** What is in a slot that must not be empty. */
  readonly need = (place: Place): Item => {
    const item = this.at(place)
    if (!item) throw new ActionError('not_possible', `${place.container} ${place.slot} is empty`)
    return item
  }

  /** The player's own items as this request leaves them. */
  own (match?: Match): Stack[] { return ownStacks(this.at, match) }

  /** A slot this request has changed has the request's id as its stack id until the server answers. */
  private ref (place: Place): SlotRef {
    return { ...place, stackId: this.changes.has(slotKey(place)) ? this.id : this.state.inventory.stackId(place) }
  }

  private change (place: Place, item: Item | undefined): void {
    this.changes.set(slotKey(place), item && item.count > 0 ? { ...item, stackId: this.id } : undefined)
  }

  private remove (place: Place, count: number): Item {
    const item = this.at(place)
    if (!item || item.count < count) throw new ActionError('not_possible', `${place.container} ${place.slot} has ${item ? `${item.count} ${item.name}` : 'nothing'}, not ${count}`)
    this.change(place, { ...item, count: item.count - count })
    return item
  }

  /** Moves items onto an empty slot or the same items; all of them without a count. */
  move (from: Place, to: Place, count = this.at(from)?.count ?? 0, type: 'take' | 'place' = to.container === 'cursor' ? 'take' : 'place'): this {
    const source = this.ref(from), destination = this.ref(to)
    const item = this.remove(from, count)
    this.change(to, { ...item, count: (this.at(to)?.count ?? 0) + count })
    this.actions.push({ type, count, source, destination })
    return this
  }

  /** The tool in a hotbar slot breaks a block, and wears. */
  mine (slot: number, tool: Item): this {
    const place: Place = { container: 'hotbar', slot }, { stackId } = this.ref(place)
    this.actions.push({ type: 'mine_block', hotbarSlot: slot, durability: numberIn(tool.nbt?.value['Damage'])!, stackId })
    this.change(place, tool)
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

  /** What the craft makes is not quite what the request says of it. */
  become (change: (item: ItemLike) => ItemLike): this {
    this.results = this.results.map(change)
    return this
  }

  /**
   * Puts the first result of the craft into `to` and the others into the player's slots; the recipe book starts with the last.
   * `first` is a slot that is filled before them. What the player has no room for goes into an empty one of `spare`.
   */
  output (to?: Place, { lastFirst = false, first, spare = [] }: { lastFirst?: boolean, first?: Place | undefined, spare?: Place[] } = {}): this {
    const results = [...this.results.entries()]
    for (const [index, told] of lastFirst ? results.reverse() : results) {
      const result = inSlot(told, this.state.globals.version)
      const size = this.state.globals.items.stackSize(result.name)
      let left = result.count, stack = 0 // what is left of all, and of the stack that is being put away
      while (left > 0) {
        if (stack === 0) {
          stack = Math.min(left, size)
          if (results.length > 1) this.actions.push({ type: 'create', result: index })
        }
        const place = (index === 0 && to) || this.roomFor(result, first) || spare.find(cell => !this.at(cell))
        if (!place) throw new ActionError('not_possible', 'The inventory is full')
        const there = this.at(place), count = place === to ? stack : Math.min(stack, size - (there?.count ?? 0))
        // Into a hotbar slot that is asked for: what the number keys do. All others of the player's slots have one name in a craft.
        const key = place === to && place.container === 'hotbar'
        const destination = this.ref(!key && isOwn(place) ? { container: 'hotbar_and_inventory', slot: place.slot } : place)
        this.change(place, { metadata: 0, ...result, ...(there && { nbt: there.nbt }), count: count + (there?.count ?? 0), stackId: 0 })
        const type = place.container === 'cursor' || (key && this.actions[0]?.type !== 'craft_creative') ? 'take' : 'place'
        this.actions.push({ type, count, source: { ...CREATED, stackId: this.id }, destination })
        left -= count
        stack -= count
      }
    }
    return this
  }

  /** Moves a stack into the player's slots, or as much of it as goes into one of them, and drops what they have no room for, or leaves it. */
  putBack (from: Place, { drops = true, once = false }: { drops?: boolean, once?: boolean | undefined } = {}): this {
    for (let item = this.at(from); item && !(once && this.actions.length); item = this.at(from)) {
      const place = this.roomFor(item)
      if (!place) return drops ? this.drop(from) : this
      this.move(from, { container: 'hotbar_and_inventory', slot: place.slot }, Math.min(item.count, this.state.globals.items.stackSize(item.name) - (this.at(place)?.count ?? 0)))
    }
    return this
  }

  /** A slot with the same item that is not full, or an empty one. */
  private roomFor (item: ItemLike, first?: Place): Place | undefined {
    const same = (i: Item) => sameItem(i, item) && i.count < this.state.globals.items.stackSize(item.name)
    const held = first && this.at(first)
    if (first && (!held || same(held))) return first
    const [stack] = this.own(same)
    return stack?.place ?? emptySlots(this.at)[0]
  }
}

/** Takes over what a request has done, once the server has answered. One that is refused, or accepted without a slot, has done nothing. */
export function accept ({ inventory }: ClientState, { changes }: Draft, response: Response): void {
  if (response.status !== ItemStackResult.Success || !response.slots.length) return
  inventory.apply(changes)
  inventory.confirm(response)
}
