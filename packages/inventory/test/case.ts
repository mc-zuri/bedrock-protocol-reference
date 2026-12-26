// A test case: a state, what is done in it, every packet of both sides, and what the state is afterwards.
import { isDeepStrictEqual } from 'node:util'
import { toJson } from '@bedrock-reference/testing'
import { draftOf, type ActionArgs, type ActionName } from '../src/actions/index.ts'
import type { Draft } from '../src/draft.ts'
import { accept } from '../src/draft.ts'
import { handlePacket } from '../src/handlers/index.ts'
import { Inventory } from '../src/inventory.ts'
import { ItemCodec, type Item } from '../src/items.ts'
import * as packets from '../src/packets/index.ts'
import type { Recipe } from '../src/recipes.ts'
import { writeRequests } from '../src/requests.ts'
import { createState, type Context, type CreativeEntry, type EnchantOption, type State, type Window } from '../src/state.ts'
import { versionInfo } from '../src/version.ts'
import { Wire, type AnyPacket, type PacketIn, type PacketOut, type Vec3 } from '@bedrock-reference/core'

/** A request by the name of its action, or one of the other things that a client does. */
export type Step =
  | { [Name in ActionName]: { action: Name, args: ActionArgs<Name> } }[ActionName]
  | { action: 'openInventory' | 'closeScreen', args: Record<string, never> }
  | { action: 'select', args: { slot: number } }
  | { action: 'clickBlock', args: { position: Vec3, face: number, at: Vec3 } }

/** What a case says of the state; the rest is as in `createState`. */
export interface StateData {
  entityId?: bigint
  position?: Vec3
  selected?: number
  lastRequest?: number
  window?: Pick<Window, 'id' | 'type'> & Partial<Pick<Window, 'data'>>
  /** By `slotKey`: "inventory 0". */
  slots?: Record<string, Item>
  recipes?: Recipe[]
  creative?: CreativeEntry[]
  enchantOptions?: EnchantOption[]
  offers?: State['offers']
  blocks?: Record<string, number>
}

/** Only what has changed. */
export interface After {
  /** null is a slot that is empty now. */
  slots?: Record<string, Item | null>
  /** null is a screen that is closed now. */
  window?: Pick<Window, 'id' | 'type'> | null
  /** The numbers of container_set_data that have changed. */
  data?: Record<number, number>
  enchantOptions?: EnchantOption[]
}

/** The same packet twice: what minecraft-data reads, and its bytes. */
export interface CasePacket { from: 'client' | 'server', name: string, params: unknown, hex: string }

export interface Case {
  name: string
  /** The build and the scenario of bedrock-observer. */
  recording: string
  /** Why there are no actions: the vanilla client did something that this client does not. */
  note?: string
  /** A packet by itself. Of crafting_data and creative_content it is a part: the recording has all of them, and wrote back the same. */
  alone?: true
  /** The network ids of the items. */
  items: Record<string, number>
  state?: StateData
  /** Usually one; the vanilla client can put several into a packet. */
  actions?: Step[]
  /** The client's packet, then what the server says to it. */
  packets: CasePacket[]
  /** Missing when the server's answer is not in the recording. */
  after?: After
}

export interface CaseFile { version: string, cases: Case[] }

/** What a version needs to read and write packets, with the items that the server has numbered so. */
export function setup (version: string, networkIds: Record<string, number>, wire = new Wire(version)): { wire: Wire, context: Context } {
  const info = versionInfo(version), items = new ItemCodec(info)
  items.register(Object.entries(networkIds).map(([name, id]) => ({ name, runtime_id: id })))
  if (items.has('shield')) wire.setShieldId(items.networkId('shield'))
  return { wire, context: { version: info, items } }
}

export const stateOf = ({ slots, window, blocks, ...known }: StateData): State => createState({
  ...known,
  inventory: new Inventory(Object.entries(slots ?? {})),
  blocks: new Map(Object.entries(blocks ?? {})),
  ...(window && { window: { ...window, data: { ...window.data }, filled: true } })
})

// (the arguments belong to the name, which the type of a union does not say)
const draft = <Name extends ActionName>({ action, args }: { action: Name, args: unknown }, state: State, context: Context) => draftOf(action, args as ActionArgs<Name>, state, context)

/** The packet that the client makes, and its requests. The state stays as it is. */
export function send (steps: Step[], state: State, context: Context): { packet: PacketOut, drafts: Draft[] } {
  const [step] = steps
  switch (step?.action) {
    case undefined: throw new Error('Nothing to do')
    case 'openInventory': return { packet: { name: 'interact', params: packets.openInventory(state) }, drafts: [] }
    case 'closeScreen': {
      if (!state.window) throw new Error('No screen is open')
      return { packet: { name: 'container_close', params: packets.containerClose(state.window) }, drafts: [] }
    }
    case 'select': return { packet: { name: 'mob_equipment', params: packets.selectSlot(state, context, step.args.slot) }, drafts: [] }
    case 'clickBlock': return { packet: { name: 'inventory_transaction', params: packets.clickBlock(state, context, step.args) }, drafts: [] }
  }
  const now = { ...state, inventory: new Inventory(state.inventory.slots) }
  const drafts = steps.map(step => {
    const made = draft(step as { action: ActionName, args: unknown }, now, context)
    now.inventory.apply(made.changes)
    now.lastRequest = made.id
    return made
  })
  return { packet: { name: 'item_stack_request', params: writeRequests(drafts.map(d => d.request), context) }, drafts }
}

/** Takes in what the server says to the requests, as the client does. */
export function receive (answers: AnyPacket[], drafts: Draft[], state: State, context: Context): void {
  for (const packet of answers) {
    handlePacket(packet as PacketIn, state, context)
    for (const made of drafts) {
      const response = state.responses.get(made.id)
      if (response) { state.responses.delete(made.id); accept(state, made, response) }
    }
  }
}

/** (Which kind of a block an item is needs all block ids of the server, so it is left out.) */
const plain = ({ variant: _, ...item }: Item): Item => item

export function changesOf (before: Pick<State, 'inventory' | 'window' | 'enchantOptions'>, now: Pick<State, 'inventory' | 'window' | 'enchantOptions'>): After {
  const slots: Record<string, Item | null> = {}
  for (const at of [...new Set([...before.inventory.slots.keys(), ...now.inventory.slots.keys()])].sort()) {
    const item = now.inventory.slots.get(at)
    // (a long of NBT that was read from a packet is another kind of array than one of a file)
    if (toJson(item) !== toJson(before.inventory.slots.get(at))) slots[at] = item ? plain(item) : null
  }
  const { window } = now
  const opened = window?.id !== before.window?.id || window?.type !== before.window?.type
  const data = Object.fromEntries(Object.entries(window?.data ?? {}).filter(([key, value]) => opened || before.window?.data[Number(key)] !== value))
  return {
    ...(Object.keys(slots).length && { slots }),
    ...(opened && { window: window ? { id: window.id, type: window.type } : null }),
    ...(Object.keys(data).length && { data }),
    ...(!isDeepStrictEqual(now.enchantOptions, before.enchantOptions) && { enchantOptions: now.enchantOptions })
  }
}

/** Plays a case: the client's packet, and what has changed after the server's. */
export function play ({ state: data = {}, actions = [] }: Pick<Case, 'state' | 'actions'>, answers: AnyPacket[], context: Context): { packet: PacketOut, after: After } {
  const state = stateOf(data), before = stateOf(data)
  const { packet, drafts } = send(actions, state, context)
  if (!isDeepStrictEqual(state.inventory.slots, before.inventory.slots)) throw new Error('Making a packet has changed the state')
  receive(answers, drafts, state, context)
  return { packet, after: changesOf(before, state) }
}
