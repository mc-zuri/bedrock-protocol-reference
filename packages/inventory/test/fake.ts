// A server for tests: it says what the test wants, and the time passes when the test says so.
import { InventoryClient, type ClientOptions } from '../src/client.ts'
import { ManualClock, settled } from '@bedrock-reference/core'
import { FakeConnection, packet } from '@bedrock-reference/testing'
import { ItemCodec } from '../src/items.ts'
import type { Context } from '../src/state.ts'
import { versionInfo } from '../src/version.ts'

export const ITEMS = { stick: 320, diamond: 321, iron_sword: 322, planks: 5 }

export function contextOf (version: string): Context {
  const info = versionInfo(version), items = new ItemCodec(info)
  items.register(Object.entries(ITEMS).map(([name, runtime_id]) => ({ name: `minecraft:${name}`, runtime_id })))
  return { version: info, items }
}

export const stack = (name: keyof typeof ITEMS, count: number, stackId: number) => ({ network_id: ITEMS[name], count, metadata: 0, has_stack_id: 1, stack_id: stackId, block_runtime_id: 0, extra: { has_nbt: false, can_place_on: [], can_destroy: [] } })
export const EMPTY = { network_id: 0 }

/** Answers requests as a server does. */
export class FakeServer extends FakeConnection {
  requests (): Array<{ request_id: number, actions: ReadonlyArray<object> }> {
    return this.sent.flatMap(p => p.name === 'item_stack_request' ? p.params.requests as Array<{ request_id: number, actions: object[] }> : [])
  }

  answer (id: number, slots: Array<[container: string, slot: number, count: number, stackId: number]> = [], status: string | number = 'ok'): void {
    const containers = slots.map(([name, slot, count, stackId]) => ({ slot_type: { container_id: name }, slots: [{ slot, count, item_stack_id: stackId, custom_name: '', durability_correction: 0 }] }))
    this.receive('item_stack_response', { responses: [{ status, request_id: id, ...(status === 'ok' && { containers }) }] })
  }
}

/** A client in the world, with 10 sticks (stack 7) in its first slot. */
export function joined (version = '1.21.42', options: Omit<ClientOptions, 'clock'> = {}) {
  const connection = new FakeServer(), clock = new ManualClock()
  const client = new InventoryClient(connection, version, { clock, ...options })
  connection.receive('start_game', { runtime_entity_id: 1n, player_gamemode: 'survival', player_position: { x: 0.5, y: 101.62, z: 0.5 }, itemstates: Object.entries(ITEMS).map(([name, id]) => ({ name: `minecraft:${name}`, runtime_id: id })) })
  connection.receive('inventory_content', { window_id: 'inventory', input: [stack('stick', 10, 7)] })
  return { connection, clock, client }
}
export { packet, settled }
