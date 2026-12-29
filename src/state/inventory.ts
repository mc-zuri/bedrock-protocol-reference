// What is in each slot.
import { ActionError } from '../errors.ts'
import { AREA_OF, type Area, type WindowArea } from '../protocol/containers.ts'
import type { PlayerSlot } from '../protocol/enums.ts'
import { shortName, type Item } from '../protocol/items.ts'
import { compound, compoundIn, int, root, string } from '../protocol/nbt.ts'
import type { ContainerName } from '../protocol/packets.ts'
import type { Response } from '../protocol/requests.ts'

export interface Place { container: ContainerName, slot: number, /** a bundle's id */ dynamicId?: number }

/** The slot the server creates results in. */
export const CREATED: Place = { container: 'creative_output', slot: 50 }
export const CURSOR: Place = { container: 'cursor', slot: 0 }
export const OFFHAND: Place = { container: 'offhand', slot: 1 }
/** A slot of the player's own 36: 0 to 8 are the hotbar. */
export const own = (slot: PlayerSlot): Place => ({ container: slot < 9 ? 'hotbar' : 'inventory', slot })

/** Whether it is one of the player's own slots: they have several names. */
export const isOwn = ({ container }: Place): boolean => AREA_OF[container] === 'inventory'

/** By what `InventoryState` knows a slot. */
export function slotKey ({ container, slot, dynamicId = 0 }: Place): string {
  const area = AREA_OF[container]
  if (area === 'offhand') return 'offhand 0' // some requests call it 1
  return area === 'bundle' ? `bundle ${dynamicId} ${slot}` : `${area} ${slot}`
}

export type Match = string | ((item: Item) => boolean)
const test = (match: Match): (item: Item) => boolean => typeof match === 'string' ? (item: Item) => item.name === shortName(match) : match

/** A place that has an item. */
export interface Stack { place: Place, item: Item }

const PLAYER: Place[] = Array.from({ length: 36 }, (_, slot) => own(slot as PlayerSlot))

/** The items of the player's own 36 slots that match, from any view of the slots. */
export const ownStacks = (at: (place: Place) => Item | undefined, match: Match = () => true): Stack[] =>
  PLAYER.flatMap(place => { const item = at(place); return item && test(match)(item) ? [{ place, item }] : [] })
export const emptySlots = (at: (place: Place) => Item | undefined): Place[] => PLAYER.filter(place => !at(place))

export class InventoryState {
  /** By `slotKey`. */
  readonly slots: Map<string, Item>
  /** The empty slots that a request without an answer has emptied, and its id. */
  readonly emptied = new Map<string, number>()

  /** How many slots the open block has. */
  size = 27

  /** The server has written into a slot that the window does not have. */
  mismatch = false

  constructor (slots: Iterable<[string, Item]> = []) { this.slots = new Map(slots) }

  readonly at = (place: Place): Item | undefined => this.slots.get(slotKey(place))

  /** What a request calls the stack in a slot. */
  stackId (place: Place): number { return this.at(place)?.stackId ?? this.emptied.get(slotKey(place)) ?? 0 }

  setSlot (area: WindowArea, slot: number, item: Item | undefined): void { this.apply([[`${area} ${slot}`, item]]) }

  setAll (area: WindowArea, items: Array<Item | undefined>): void {
    this.clear(area)
    if (area === 'open' && items.length) this.size = items.length
    items.forEach((item, slot) => this.setSlot(area, slot, item))
  }

  clear (area: Area): void {
    for (const at of [...this.slots.keys()]) if (at.startsWith(area + ' ')) this.slots.delete(at)
  }

  /** The items in the player's own 36 slots. */
  own (match?: Match): Stack[] { return ownStacks(this.at, match) }
  find (match: Match): Place | undefined { return this.own(match)[0]?.place }
  count (match: Match): number { return this.own(match).reduce((sum, { item }) => sum + item.count, 0) }
  empty (): Place[] { return emptySlots(this.at) }

  /** The slot of an item that the player has. */
  require (match: Match, count = 1): Place {
    const found = this.own(match).find(({ item }) => item.count >= count)
    if (!found) throw new ActionError('not_possible', `The player has no ${count} ${typeof match === 'string' ? match : 'such item'} in one stack`)
    return found.place
  }

  requireEmpty (): Place {
    const [place] = this.empty()
    if (!place) throw new ActionError('not_possible', 'The inventory is full')
    return place
  }

  /** Takes over what a request does. Its stacks have the request's id until `confirm`. */
  apply (changes: Iterable<[string, Item | undefined]>): void {
    for (const [at, item] of changes) {
      if (item) this.slots.set(at, item)
      else this.slots.delete(at)
    }
  }

  /** Takes over the counts, the stack ids, the damage and the names of the server's answer, except where a later request has changed the slot. */
  confirm ({ id, slots }: Response): void {
    for (const { count, stackId, name, durability, ...place } of slots) {
      const at = slotKey(place)
      const item = this.slots.get(at)
      if (!item || (item.stackId < 0 && item.stackId !== id)) continue
      const tags = {
        ...(durability && { Damage: int(durability) }),
        ...(name && { display: compound({ ...compoundIn(item.nbt?.value['display']), Name: string(name) }) })
      }
      this.apply([[at, count === 0 ? undefined : { ...item, count, stackId, request: id, ...(Object.keys(tags).length && { nbt: root({ ...item.nbt?.value, ...tags }) }) }]])
    }
  }
}
