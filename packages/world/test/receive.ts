import type { PacketIn, PacketsIn } from '@bedrock-reference/core'
import { packet } from '@bedrock-reference/testing'
import { handlePacket } from '../src/handlers/index.ts'
import { columnAt, createContext, createState, type State } from '../src/state.ts'

export const VERSION = '1.21.0'
export const context = createContext(VERSION)
context.registry.handleStartGame({})
export const id = (name: string): number => context.registry.blocksByName[name]?.defaultState ?? 0

/** A world with the column 0 0. */
export function world (): State {
  const state = createState(VERSION)
  columnAt(state, context, 0, 0)
  return state
}

/** The state after a packet, with the fields that the test is about. */
export async function after<Name extends keyof PacketsIn> (name: Name, params: object, state = world()): Promise<State> {
  await handlePacket({ name, params: packet(name, params) } as PacketIn<Name>, state, context)
  return state
}
