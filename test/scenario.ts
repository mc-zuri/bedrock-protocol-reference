// A step of the client, and the packet that it makes from a state.
import { draftOf, type ActionArgs, type ActionName } from '../src/actions/index.ts'
import * as packets from '../src/packets/index.ts'
import type { Vec3 } from '../src/protocol/index.ts'
import { Inventory } from '../src/inventory.ts'
import type { Item } from '../src/items.ts'
import type { Recipe } from '../src/recipes.ts'
import { createState, type Context, type CreativeEntry, type EnchantOption, type State, type Window } from '../src/state.ts'
import type { PacketOut } from '../src/wire.ts'

/** An action by its name with its arguments, or one of the packets that are not a request. */
export type Step =
  | { [Name in ActionName]: { action: Name, args: ActionArgs<Name> } }[ActionName]
  | { packet: 'openInventory' | 'containerClose' }
  | { packet: 'selectSlot', slot: number }
  | { packet: 'clickBlock', position: Vec3, face: number, at: Vec3 }

export function packetOf (step: Step, state: State, context: Context): PacketOut {
  if ('action' in step) return { name: 'item_stack_request', params: packets.itemStackRequest(requestOf(step, state, context)) }
  switch (step.packet) {
    case 'openInventory': return { name: 'interact', params: packets.openInventory(state) }
    case 'containerClose': {
      if (!state.window) throw new Error('No screen is open')
      return { name: 'container_close', params: packets.containerClose(state.window) }
    }
    case 'selectSlot': return { name: 'mob_equipment', params: packets.selectSlot(state, context, step.slot) }
    case 'clickBlock': return { name: 'inventory_transaction', params: packets.clickBlock(state, context, step) }
  }
}

// (the arguments belong to the name, which the type of a union does not say)
const requestOf = <Name extends ActionName>({ action, args }: { action: Name, args: unknown }, state: State, context: Context) => draftOf(action, args as ActionArgs<Name>, state, context)

/** What a scenario says of the state; the rest is as in `createState`. */
export interface StateData {
  entityId?: bigint
  position?: Vec3
  selected?: number
  lastRequest?: number
  window?: Pick<Window, 'id' | 'type'>
  /** By `slotKey`: "inventory 0". */
  slots?: Record<string, Item>
  recipes?: Recipe[]
  creative?: CreativeEntry[]
  enchantOptions?: EnchantOption[]
  offers?: State['offers']
  blocks?: Record<string, number>
}

/** What the vanilla client has sent when its game was in a state. */
export interface Scenario { name: string, state: StateData, step: Step, /** its bytes in hex */ packet: string }
export interface ScenarioFile { version: string, build: string, /** network ids */ items: Record<string, number>, scenarios: Scenario[] }

export const stateOf = ({ slots, window, blocks, ...known }: StateData): State => createState({
  ...known,
  inventory: new Inventory(Object.entries(slots ?? {})),
  blocks: new Map(Object.entries(blocks ?? {})),
  ...(window && { window: { ...window, data: {}, filled: true } })
})

// JSON has no bigint: 5n is "5n"
export const toJson = (value: unknown): string => JSON.stringify(value, (_key, v: unknown) => typeof v === 'bigint' ? `${v}n` : v)
export const fromJson = (text: string): unknown => JSON.parse(text, (_key, v: unknown) => typeof v === 'string' && /^-?\d+n$/.test(v) ? BigInt(v.slice(0, -1)) : v)
