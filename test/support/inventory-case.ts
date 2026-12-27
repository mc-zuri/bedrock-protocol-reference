// A test case: a state, what is done in it, every packet of both sides, and what the state is afterwards.
import { isDeepStrictEqual } from 'node:util'
import { draftOf, type ActionArgs, type ActionName } from '../../src/actions/index.ts'
import type { BlockFace, HotbarSlot } from '../../src/protocol/enums.ts'
import type { Item } from '../../src/protocol/items.ts'
import type { Vec3 } from '../../src/protocol/packets.ts'
import { writeRequests } from '../../src/protocol/requests.ts'
import { Wire, type AnyPacket, type PacketIn, type PacketOut } from '../../src/protocol/wire.ts'
import { accept, type Draft } from '../../src/state/draft.ts'
import { applyPacket } from '../../src/state/handlers/index.ts'
import { InventoryState } from '../../src/state/inventory.ts'
import type { Recipe } from '../../src/state/recipes.ts'
import type { EnchantOption, ScreenState, Window } from '../../src/state/screen.ts'
import { createGlobals, createState, type ClientState, type CreativeEntry, type Globals } from '../../src/state/state.ts'
import { blockKey } from '../../src/state/world.ts'
import { toJson } from './json.ts'
import * as codecs from '../../src/protocol/codecs/index.ts'

/** A request by the name of its action, or one of the other things that a client does. */
export type Step =
  | { [Name in ActionName]: { action: Name, args: ActionArgs<Name> } }[ActionName]
  | { action: 'openInventory' | 'closeScreen', args: Record<string, never> }
  | { action: 'select', args: { slot: HotbarSlot } }
  | { action: 'clickBlock', args: { position: Vec3, face: BlockFace, at: Vec3 } }

/** What a case says of the state; the rest is as in `createState`. */
export interface StateData {
  entityId?: bigint
  position?: Vec3
  selected?: HotbarSlot
  lastRequest?: number
  window?: Pick<Window, 'id' | 'type'> & Partial<Pick<Window, 'data'>>
  /** By `slotKey`: "inventory 0". */
  slots?: Record<string, Item>
  recipes?: Recipe[]
  creative?: CreativeEntry[]
  enchantOptions?: EnchantOption[]
  offers?: ScreenState['offers']
  /** The runtime ids of the blocks that a click names, by `blockKey`. */
  blocks?: Record<string, number>
}

export interface CaseState extends ClientState { blocks: Record<string, number> }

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
export function setup (version: string, networkIds: Record<string, number>, wire = new Wire(version)): { wire: Wire, globals: Globals } {
  const globals = createGlobals(version), { items } = globals
  items.register(Object.entries(networkIds).map(([name, id]) => ({ name, runtime_id: id })))
  if (items.has('shield')) wire.setShieldId(items.networkId('shield'))
  return { wire, globals }
}

export function caseState ({ entityId, position, selected, lastRequest, window, slots = {}, recipes = [], creative = [], enchantOptions = [], offers = [], blocks = {} }: StateData, globals: Globals): CaseState {
  const state = createState({ ...globals, recipes, creative })
  Object.assign(state.player, { ...(entityId !== undefined && { entityId }), ...(position && { position }), ...(selected !== undefined && { selected }) })
  if (lastRequest !== undefined) state.requests.last = lastRequest
  return { ...state, inventory: new InventoryState(Object.entries(slots)), screen: { window: window && { ...window, data: { ...window.data }, filled: true }, enchantOptions, offers }, blocks }
}

// (the arguments belong to the name, which the type of a union does not say)
const draft = <Name extends ActionName>({ action, args }: { action: Name, args: unknown }, state: ClientState) => draftOf(action, args as ActionArgs<Name>, state)

/** The packet that the client makes, and its requests. The state stays as it is. */
export function send (steps: Step[], state: CaseState): { packet: PacketOut, drafts: Draft[] } {
  const [step] = steps
  switch (step?.action) {
    case undefined: throw new Error('Nothing to do')
    case 'openInventory': return { packet: { name: 'interact', params: codecs.openInventory(state) }, drafts: [] }
    case 'closeScreen': {
      if (!state.screen.window) throw new Error('No screen is open')
      return { packet: { name: 'container_close', params: codecs.containerClose(state.screen.window) }, drafts: [] }
    }
    case 'select': return { packet: { name: 'mob_equipment', params: codecs.selectSlot(state, step.args.slot) }, drafts: [] }
    case 'clickBlock': return { packet: { name: 'inventory_transaction', params: codecs.clickBlock(state, { ...step.args, block: state.blocks[blockKey(step.args.position)] ?? 0 }) }, drafts: [] }
    default: break
  }
  const now = { ...state, inventory: new InventoryState(state.inventory.slots), requests: { ...state.requests } }
  const drafts = steps.map(step => {
    const made = draft(step as { action: ActionName, args: unknown }, now)
    now.inventory.apply(made.changes)
    now.requests.last = made.id
    return made
  })
  return { packet: { name: 'item_stack_request', params: writeRequests(drafts.map(d => d.request), state.globals) }, drafts }
}

/** Takes in what the server says to the requests, as the client does. */
export function receive (answers: AnyPacket[], drafts: Draft[], state: CaseState): void {
  for (const packet of answers) {
    applyPacket(state, packet as PacketIn)
    for (const made of drafts) {
      const response = state.requests.responses.get(made.id)
      if (response) { state.requests.responses.delete(made.id); accept(state, made, response) }
    }
  }
}

/** (Which kind of a block an item is needs all block ids of the server, so it is left out.) */
const plain = ({ variant: _, ...item }: Item): Item => item

export function changesOf (before: Pick<ClientState, 'inventory' | 'screen'>, now: Pick<ClientState, 'inventory' | 'screen'>): After {
  const slots: Record<string, Item | null> = {}
  for (const at of [...new Set([...before.inventory.slots.keys(), ...now.inventory.slots.keys()])].sort()) {
    const item = now.inventory.slots.get(at)
    // (a long of NBT that was read from a packet is another kind of array than one of a file)
    if (toJson(item) !== toJson(before.inventory.slots.get(at))) slots[at] = item ? plain(item) : null
  }
  const { screen: { window, enchantOptions } } = now
  const opened = window?.id !== before.screen.window?.id || window?.type !== before.screen.window?.type
  const data = Object.fromEntries(Object.entries(window?.data ?? {}).filter(([key, value]) => opened || before.screen.window?.data[Number(key)] !== value))
  return {
    ...(Object.keys(slots).length && { slots }),
    ...(opened && { window: window ? { id: window.id, type: window.type } : null }),
    ...(Object.keys(data).length && { data }),
    ...(!isDeepStrictEqual(enchantOptions, before.screen.enchantOptions) && { enchantOptions })
  }
}

/** Plays a case: the client's packet, and what has changed after the server's. */
export function play ({ state: data = {}, actions = [] }: Pick<Case, 'state' | 'actions'>, answers: AnyPacket[], globals: Globals): { packet: PacketOut, after: After } {
  const state = caseState(data, globals), before = caseState(data, globals)
  const { packet, drafts } = send(actions, state)
  if (!isDeepStrictEqual(state.inventory.slots, before.inventory.slots)) throw new Error('Making a packet has changed the state')
  receive(answers, drafts, state)
  for (const problem of state.problems) throw problem
  return { packet, after: changesOf(before, state) }
}
