import { handlePacket } from '../src/handlers/index.ts'
import type { PacketIn, PacketsIn } from '@bedrock-reference/core'
import { Inventory } from '../src/inventory.ts'
import { createState, type State, type Window } from '../src/state.ts'
import { contextOf, packet } from './fake.ts'

/** The state after a packet, from what was known before it. */
export function after<Name extends keyof PacketsIn> (name: Name, params: object, known: Partial<State> = {}, version = '1.21.42'): State {
  const state = createState(known)
  handlePacket({ name, params: packet(name, params) } as PacketIn<Name>, state, contextOf(version))
  return state
}

/** What is in the slots, to compare. */
export const slotsOf = ({ slots }: State['inventory']): Record<string, string> => Object.fromEntries([...slots].map(([at, { name, count, stackId }]) => [at, `${count} ${name} #${stackId}`]))
/** One diamond (stack 4) in slot 3. */
export const withDiamond = (): Partial<State> => ({ inventory: new Inventory([['inventory 3', { name: 'diamond', count: 1, metadata: 0, stackId: 4 }]]) })
export const windowOf = (type: Window['type'], filled = true): Window => ({ id: 4, type, data: {}, filled })
export const POSITION = { x: 1, y: 2, z: 3 }
