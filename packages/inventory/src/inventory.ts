// What is in each slot.
import { shortName, type Item } from './items.ts'
import { compound, compoundIn, int, root, string } from '@bedrock-reference/core/nbt'
import type { ContainerName } from '@bedrock-reference/core'
import type { Response } from './requests.ts'

export interface Place { container: ContainerName, slot: number }

/** The slot the server creates results in. */
export const CREATED: Place = { container: 'creative_output', slot: 50 }
export const CURSOR: Place = { container: 'cursor', slot: 0 }
export const OFFHAND: Place = { container: 'offhand', slot: 1 }
/** A slot of the player's own 36: 0 to 8 are the hotbar. */
export const own = (slot: number): Place => ({ container: slot < 9 ? 'hotbar' : 'inventory', slot })

export const OWN = /^(hotbar|inventory|hotbar_and_inventory)$/
/** Containers of a block or an entity; the slots of all other screens belong to the player ("ui"). */
const OPEN = /^(container|barrel|shulker|horse_equip|crafter|(furnace|brewing)_\w+|(blast_furnace|smoker)_ingredient)$/

/** Several names can mean the same slot. */
export function slotKey ({ container, slot }: Place): string {
  if (OWN.test(container)) return `inventory ${slot}`
  if (container === 'offhand') return 'offhand 0'
  if (container === 'armor') return `armor ${slot}`
  return `${OPEN.test(container) ? 'open' : 'ui'} ${slot}`
}

export type Area = 'inventory' | 'armor' | 'offhand' | 'ui' | 'open'
export type Match = string | ((item: Item) => boolean)
const test = (match: Match): (item: Item) => boolean => typeof match === 'string' ? (item: Item) => item.name === shortName(match) : match

/** A place that has an item. */
export interface Stack { place: Place, item: Item }

const PLAYER = Array.from({ length: 36 }, (_, slot) => own(slot))

/** The items of the player's own 36 slots that match, from any view of the slots. */
export const ownStacks = (at: (place: Place) => Item | undefined, match: Match = () => true): Stack[] =>
  PLAYER.flatMap(place => { const item = at(place); return item && test(match)(item) ? [{ place, item }] : [] })
export const emptySlots = (at: (place: Place) => Item | undefined): Place[] => PLAYER.filter(place => !at(place))

export class Inventory {
  /** By `slotKey`. */
  readonly slots: Map<string, Item>

  constructor (slots: Iterable<[string, Item]> = []) { this.slots = new Map(slots) }

  readonly at = (place: Place): Item | undefined => this.slots.get(slotKey(place))

  setSlot (area: Area, slot: number, item: Item | undefined): void { this.apply([[`${area} ${slot}`, item]]) }

  setAll (area: Area, items: Array<Item | undefined>): void {
    this.clear(area)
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
    if (!found) throw new Error(`The player has no ${count} ${typeof match === 'string' ? match : 'such item'} in one stack`)
    return found.place
  }

  requireEmpty (): Place {
    const [place] = this.empty()
    if (!place) throw new Error('The inventory is full')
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
    for (const { container, slot, count, stackId, name, durability } of slots) {
      const at = slotKey({ container, slot })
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
