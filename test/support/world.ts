// The world of 1.21.0, for the tests that are about blocks.
import type { PacketsIn } from '../../src/protocol/packets.ts'
import type { PacketIn } from '../../src/protocol/wire.ts'
import { applyPacket } from '../../src/state/handlers/index.ts'
import { createGlobals, createState } from '../../src/state/state.ts'
import { columnAt, createWorld, type WorldState } from '../../src/state/world.ts'
import { packet } from './fake-connection.ts'

export const VERSION = '1.21.0'
const globals = createGlobals(VERSION)
globals.registry.handleStartGame({})
export const id = (name: string): number => globals.registry.blocksByName[name]?.defaultState ?? 0

export const emptyWorld = (): WorldState => createWorld(globals.registry)

/** With the column 0 0. */
export function world (): WorldState {
  const made = emptyWorld()
  columnAt(made, 0, 0)
  return made
}

/** The world after a packet, with the fields that the test is about. */
export function after<Name extends keyof PacketsIn> (name: Name, params: object, known = world()): WorldState {
  const state = { ...createState(globals), world: known }
  applyPacket(state, { name, params: packet(name, params) } as PacketIn<Name>)
  for (const problem of state.problems) throw problem
  return known
}
