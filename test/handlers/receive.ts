import { handlePacket } from '../../src/handlers/index.ts'
import type { PacketsIn } from '../../src/protocol/index.ts'
import type { PacketIn } from '../../src/wire.ts'
import { createState, type State } from '../../src/state.ts'
import { contextOf, packet } from '../fake.ts'

/** The state after a packet, from what was known before it. */
export function after<Name extends keyof PacketsIn> (name: Name, params: object, known: Partial<State> = {}, version = '1.21.42'): State {
  const state = createState(known)
  handlePacket({ name, params: packet(name, params) } as PacketIn<Name>, state, contextOf(version))
  return state
}
