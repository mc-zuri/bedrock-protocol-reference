// A server for tests: it says what the test wants, and the time passes when the test says so.
import { Client, type ClientOptions } from '../../src/client/client.ts'
import { ManualClock } from '../../src/client/clock.ts'
import type { ItemLike } from '../../src/protocol/items.ts'
import { type Tagged } from '../../src/protocol/nbt.ts'
import type { PacketsIn, PacketsOut, WindowType } from '../../src/protocol/packets.ts'
import { slotKey, type InventoryState, type Place } from '../../src/state/inventory.ts'
import type { PlayerState } from '../../src/state/player.ts'
import type { Recipe } from '../../src/state/recipes.ts'
import type { EnchantOption, Window } from '../../src/state/screen.ts'
import { createGlobals, createState, type ClientState, type CreativeEntry, type Entity, type Globals } from '../../src/state/state.ts'
import { FakeConnection } from './fake-connection.ts'

export const ITEMS = { stick: 320, diamond: 321, iron_sword: 322, planks: 5 }

/** The ids of the items that a test adds begin here. */
export const ITEM_IDS = 1000
export const itemStates = (more: string[]) => [...Object.entries(ITEMS), ...more.map((name, i) => [name, ITEM_IDS + i] as const)].map(([name, runtime_id]) => ({ name: `minecraft:${name}`, runtime_id }))

/** The server has the items of ITEMS, and `more`. */
export function globalsOf (version: string, more: string[] = []): Globals {
  const globals = createGlobals(version)
  globals.items.register(itemStates(more))
  return globals
}

/** What a test says of a state; the rest is as in `createState`. */
export interface Known {
  player?: Partial<PlayerState>
  inventory?: InventoryState
  window?: Window
  enchantOptions?: EnchantOption[]
  offers?: Tagged[]
  recipes?: Recipe[]
  creative?: CreativeEntry[]
  entities?: Map<bigint, Entity>
}

export function stateOf ({ player, inventory, window, enchantOptions = [], offers = [], recipes = [], creative = [], entities = new Map() }: Known = {}, version = '1.21.42'): ClientState {
  const state = createState({ ...globalsOf(version), recipes, creative })
  return { ...state, entities, player: { ...state.player, ...player }, inventory: inventory ?? state.inventory, screen: { window, enchantOptions, offers } }
}

/** An entity that stands still at 0, but for what the test says. */
export const entityOf = (type: string, uniqueId: bigint, more: Partial<Entity> = {}): Entity => ({
  type, uniqueId, position: { x: 0, y: 0, z: 0 }, rotation: { pitch: 0, yaw: 0, headYaw: 0 }, velocity: { x: 0, y: 0, z: 0 }, onGround: false, attributes: new Map(), metadata: new Map(), ...more
})

export const stack = (name: keyof typeof ITEMS, count: number, stackId: number) => ({ network_id: ITEMS[name], count, metadata: 0, has_stack_id: 1, stack_id: stackId, block_runtime_id: 0, extra: { has_nbt: false, can_place_on: [], can_destroy: [] } })
export const EMPTY = { network_id: 0 }

/** Answers requests as a server does. What it sends is in the state at once: each packet has a tick of its own. */
export class FakeServer extends FakeConnection {
  /** Accepts every request at once. */
  accepts = false
  client?: Client

  override receive (name: keyof PacketsIn, params: object): void {
    super.receive(name, params)
    this.client?.step()
  }

  override queue<Name extends keyof PacketsOut> (name: Name, params: PacketsOut[Name]): void {
    super.queue(name, params)
    const ids = name === 'item_stack_request' && 'requests' in params ? (params.requests as Array<{ request_id: number }>).map(r => r.request_id) : []
    // a slot that nothing is in: the client keeps what it expects
    if (this.accepts) for (const id of ids) queueMicrotask(() => this.answer(id, [['horse_equip', 99, 0, 0]]))
    if (this.accepts && name === 'container_close') queueMicrotask(() => this.receive('container_close', params))
  }

  requests (): Array<{ request_id: number, actions: ReadonlyArray<object> }> {
    return this.sent.flatMap(p => p.name === 'item_stack_request' ? p.params.requests as Array<{ request_id: number, actions: object[] }> : [])
  }

  answer (id: number, slots: Array<[container: string, slot: number, count: number, stackId: number]> = [], status: string | number = 'ok'): void {
    const containers = slots.map(([name, slot, count, stackId]) => ({ slot_type: { container_id: name }, slots: [{ slot, count, item_stack_id: stackId, custom_name: '', durability_correction: 0 }] }))
    this.receive('item_stack_response', { responses: [{ status, request_id: id, ...(status === 'ok' && { containers }) }] })
  }
}

/** A client in the world, with 10 sticks (stack 7) in its first slot. */
export function joined (version = '1.21.42', options: ClientOptions = {}, more: string[] = []) {
  const connection = new FakeServer(), clock = new ManualClock()
  const client = new Client(connection, version, { clock, ...options })
  connection.client = client
  connection.receive('start_game', { entity_id: 1n, runtime_entity_id: 1n, player_gamemode: 'survival', player_position: { x: 0.5, y: 101.62, z: 0.5 }, itemstates: itemStates(more) })
  connection.receive('inventory_content', { window_id: 'inventory', input: [stack('stick', 10, 7)] })
  return { connection, clock, client }
}

/** A client with a screen open and these items, on a server that accepts everything. */
export function playing (window: WindowType | undefined, items: Array<[Place, ItemLike]>, { version, more = [], recipes = [] }: { version?: string, more?: string[], recipes?: Recipe[] } = {}) {
  const { connection, clock, client } = joined(version, {}, [...items.map(([, { name }]) => name), ...more])
  connection.accepts = true
  const { state } = client
  state.inventory.slots.clear()
  state.inventory.apply(items.map(([place, item], i) => [slotKey(place), { metadata: 0, stackId: 100 + i, ...item }]))
  state.globals.recipes = recipes
  if (window) state.screen.window = { id: 5, type: window, data: {}, filled: true }
  /** The types of the actions of each request. */
  const sent = () => connection.requests().map(r => r.actions.map(a => 'type_id' in a ? a.type_id : ''))
  /** What a slot has. */
  const at = (place: Place) => { const item = state.inventory.at(place); return item && `${item.count} ${item.name}` }
  return { connection, clock, client, state, sent, at }
}

export const recipe = (id: number, station: string, ingredients: Array<string | Recipe['ingredients'][number]>, results: ItemLike[], more: Partial<Recipe> = {}): Recipe => ({
  id, name: results[0]?.name ?? 'nothing', kind: 'shapeless', station, priority: 0,
  ingredients: ingredients.map(i => typeof i === 'string' ? { type: 'item', name: i, count: 1 } : i),
  results: results.map(item => ({ metadata: 0, stackId: 0, ...item })), ...more
})
