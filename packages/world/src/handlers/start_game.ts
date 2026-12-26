import type { Handler } from './handler.ts'

const DIMENSIONS: Record<string, number> = { overworld: 0, nether: 1, end: 2 }

/** Says whether the runtime ids of blocks are hashes. */
export const startGame: Handler<'start_game'> = (packet, state, { registry }) => {
  registry.handleStartGame(packet)
  state.dimension = typeof packet.dimension === 'number' ? packet.dimension : DIMENSIONS[packet.dimension] ?? 0
}
