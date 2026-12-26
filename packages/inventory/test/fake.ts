// A server for tests: it says what the test wants, and the time passes when the test says so.
import { InventoryClient, type ClientOptions } from '../src/client.ts'
import { ManualClock, settled, type PacketsOut, type WindowType } from '@bedrock-reference/core'
import { FakeConnection, packet } from '@bedrock-reference/testing'
import { slotKey, type Place } from '../src/inventory.ts'
import { ItemCodec, type ItemLike } from '../src/items.ts'
import type { Recipe } from '../src/recipes.ts'
import type { Context } from '../src/state.ts'
import { versionInfo } from '../src/version.ts'

export const ITEMS = { stick: 320, diamond: 321, iron_sword: 322, planks: 5 }

const itemStates = (more: string[]) => [...Object.entries(ITEMS), ...more.map((name, i) => [name, 1000 + i] as const)].map(([name, runtime_id]) => ({ name: `minecraft:${name}`, runtime_id }))

/** The server has the items of ITEMS, and `more`. */
export function contextOf (version: string, more: string[] = []): Context {
  const info = versionInfo(version), items = new ItemCodec(info)
  items.register(itemStates(more))
  return { version: info, items }
}

export const stack = (name: keyof typeof ITEMS, count: number, stackId: number) => ({ network_id: ITEMS[name], count, metadata: 0, has_stack_id: 1, stack_id: stackId, block_runtime_id: 0, extra: { has_nbt: false, can_place_on: [], can_destroy: [] } })
export const EMPTY = { network_id: 0 }

/** Answers requests as a server does. */
export class FakeServer extends FakeConnection {
  /** Accepts every request at once. */
  accepts = false

  override queue<Name extends keyof PacketsOut> (name: Name, params: PacketsOut[Name]): void {
    super.queue(name, params)
    const id = this.requests().at(-1)?.request_id
    // a slot that nothing is in: the client keeps what it expects
    if (this.accepts && name === 'item_stack_request' && id !== undefined) queueMicrotask(() => this.answer(id, [['horse_equip', 99, 0, 0]]))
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
export function joined (version = '1.21.42', options: Omit<ClientOptions, 'clock'> = {}, more: string[] = []) {
  const connection = new FakeServer(), clock = new ManualClock()
  const client = new InventoryClient(connection, version, { clock, ...options })
  connection.receive('start_game', { runtime_entity_id: 1n, player_gamemode: 'survival', player_position: { x: 0.5, y: 101.62, z: 0.5 }, itemstates: itemStates(more) })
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
  state.recipes = recipes
  if (window) state.window = { id: 5, type: window, data: {}, filled: true }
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
export { packet, settled }
