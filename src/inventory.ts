// What is in each slot, and a request in the making.
import type { Item, ItemCodec, ItemLike } from './items.ts'
import type { Action, Cause, Request, Response, SlotRef } from './requests.ts'

export interface Place { container: string, slot: number }

/** The slot the server creates results in. */
export const CREATED: Place = { container: 'creative_output', slot: 50 }
export const CURSOR: Place = { container: 'cursor', slot: 0 }
export const OFFHAND: Place = { container: 'offhand', slot: 1 }
/** A slot of the player's own 36: 0 to 8 are the hotbar. */
export const own = (slot: number): Place => ({ container: slot < 9 ? 'hotbar' : 'inventory', slot })

const OWN = /^(hotbar|inventory|hotbar_and_inventory)$/
/** Containers of a block or an entity; the slots of all other screens belong to the player ("ui"). */
const OPEN = /^(container|barrel|shulker|horse_equip|crafter|(furnace|brewing)_\w+|(blast_furnace|smoker)_ingredient)$/

/** Several names can mean the same slot. */
function key ({ container, slot }: Place): string {
  if (OWN.test(container)) return `inventory ${slot}`
  if (container === 'offhand') return 'offhand 0'
  if (container === 'armor') return `armor ${slot}`
  return `${OPEN.test(container) ? 'open' : 'ui'} ${slot}`
}

export type Area = 'inventory' | 'armor' | 'offhand' | 'ui' | 'open'
export type Match = string | ((item: Item) => boolean)
const test = (match: Match) => typeof match === 'string' ? (item: Item) => item.name === match.replace(/^minecraft:/, '') : match

export class Inventory {
  private readonly slots = new Map<string, Item>()

  at (place: Place): Item | undefined { return this.slots.get(key(place)) }

  setSlot (area: Area, slot: number, item: Item | undefined): void {
    if (item) this.slots.set(`${area} ${slot}`, item)
    else this.slots.delete(`${area} ${slot}`)
  }

  setAll (area: Area, items: Array<Item | undefined>): void {
    this.clear(area)
    items.forEach((item, slot) => this.setSlot(area, slot, item))
  }

  clear (area: Area): void {
    for (const at of [...this.slots.keys()]) if (at.startsWith(area + ' ')) this.slots.delete(at)
  }

  /** The items in the player's own 36 slots. */
  own (match: Match = () => true): Array<{ place: Place, item: Item }> {
    return Array.from({ length: 36 }, (_, slot) => ({ place: own(slot), item: this.at(own(slot))! })).filter(({ item }) => item && test(match)(item))
  }

  find (match: Match): Place | undefined { return this.own(match)[0]?.place }

  count (match: Match): number { return this.own(match).reduce((sum, { item }) => sum + item.count, 0) }

  empty (): Place[] { return Array.from({ length: 36 }, (_, slot) => own(slot)).filter(place => !this.at(place)) }

  /** Takes over what an accepted request did, with the counts and stack ids that the server answered. */
  commit (draft: Draft, response: Response): void {
    for (const [at, item] of draft.changes) {
      if (item) this.slots.set(at, item)
      else this.slots.delete(at)
    }
    for (const slot of response.slots) {
      const at = key(slot)
      const item = this.slots.get(at)
      if (slot.count === 0) this.slots.delete(at)
      else if (item) this.slots.set(at, { ...item, count: slot.count, stackId: slot.stackId })
    }
  }
}

/** One request: every action changes the draft's slots, so that the next ones name the stacks as the server will. */
export class Draft {
  readonly id: number
  readonly actions: Action[] = []
  readonly names: string[] = []
  cause?: Cause
  readonly changes = new Map<string, Item | undefined>()
  private readonly inventory: Inventory
  private readonly codec: ItemCodec
  private results: ItemLike[] = []

  constructor (id: number, inventory: Inventory, codec: ItemCodec) {
    this.id = id
    this.inventory = inventory
    this.codec = codec
  }

  get request (): Request { return { id: this.id, actions: this.actions, names: this.names, cause: this.cause } }

  at (place: Place): Item | undefined {
    return this.changes.has(key(place)) ? this.changes.get(key(place)) : this.inventory.at(place)
  }

  /** The player's own items as this request leaves them. */
  own (match: Match): Array<{ place: Place, item: Item }> {
    return Array.from({ length: 36 }, (_, slot) => ({ place: own(slot), item: this.at(own(slot))! })).filter(({ item }) => item && test(match)(item))
  }

  /** A slot this request has changed has the request's id as its stack id until the server answers. */
  private ref (place: Place): SlotRef {
    return { ...place, stackId: this.changes.has(key(place)) ? this.id : this.inventory.at(place)?.stackId ?? 0 }
  }

  private change (place: Place, item: Item | undefined): void {
    this.changes.set(key(place), item && item.count > 0 ? { ...item, stackId: this.id } : undefined)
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

  /** Starts a craft: the action and the items it makes. `tell` is false where the client does not name them to the server. */
  craft (action: Action, results: ItemLike[], times = 1, tell = true): this {
    this.actions.push(action)
    if (tell) this.actions.push({ type: 'results_deprecated', items: results, times })
    this.results = results.map(item => ({ ...item, count: item.count * times }))
    return this
  }

  /** Puts the results of the craft into `to`, or into empty slots of the player. */
  output (to?: Place): this {
    this.results.forEach((result, index) => {
      if (this.results.length > 1) this.actions.push({ type: 'create', result: index })
      let left = result.count
      while (left > 0) {
        const place = (index === 0 && to) || this.roomFor(result)
        const count = place === to ? left : Math.min(left, this.codec.stackSize(result.name) - (this.at(place)?.count ?? 0))
        // the client names the player's slots so in every craft; the server answers for each name that a request uses
        const destination = this.ref(OWN.test(place.container) ? { container: 'hotbar_and_inventory', slot: place.slot } : place)
        this.change(place, { metadata: 0, ...result, count: count + (this.at(place)?.count ?? 0), stackId: 0 })
        this.actions.push({ type: place.container === 'cursor' ? 'take' : 'place', count, source: { ...CREATED, stackId: this.id }, destination })
        left -= count
      }
    })
    return this
  }

  /** A slot with the same item that is not full, or an empty one. */
  private roomFor (item: ItemLike): Place {
    const same = (i: Item) => i.name === item.name && i.metadata === (item.metadata ?? 0) && !i.nbt && !item.nbt && i.count < this.codec.stackSize(item.name)
    const [stack] = this.own(same)
    const place = stack?.place ?? Array.from({ length: 36 }, (_, slot) => own(slot)).find(p => !this.at(p))
    if (!place) throw new Error('The inventory is full')
    return place
  }
}
