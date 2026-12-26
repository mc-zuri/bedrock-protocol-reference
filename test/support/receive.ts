import type { PacketsIn } from '../../src/protocol/packets.ts'
import type { PacketIn } from '../../src/protocol/wire.ts'
import { applyPacket } from '../../src/state/handlers/index.ts'
import { InventoryState } from '../../src/state/inventory.ts'
import type { Window } from '../../src/state/screen.ts'
import type { ClientState } from '../../src/state/state.ts'
import { packet } from './fake-connection.ts'
import { stateOf, type Known } from './fake.ts'

/** The state after a packet with the fields that the test is about, from what was known before it. */
export function after<Name extends keyof PacketsIn> (name: Name, params: object, known: Known = {}, version = '1.21.42'): ClientState {
  const state = stateOf(known, version)
  applyPacket(state, { name, params: packet(name, params) } as PacketIn<Name>)
  for (const problem of state.problems) throw problem
  return state
}

/** What is in the slots, to compare. */
export const slotsOf = ({ slots }: InventoryState): Record<string, string> => Object.fromEntries([...slots].map(([at, { name, count, stackId }]) => [at, `${count} ${name} #${stackId}`]))
/** One diamond (stack 4) in slot 3. */
export const withDiamond = (): Known => ({ inventory: new InventoryState([['inventory 3', { name: 'diamond', count: 1, metadata: 0, stackId: 4 }]]) })
export const windowOf = (type: Window['type'], filled = true): Window => ({ id: 4, type, data: {}, filled })
export const POSITION = { x: 1, y: 2, z: 3 }
