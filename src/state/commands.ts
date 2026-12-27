// Answers to command_request packets, correlated by origin UUID.
import type { PacketsIn } from '../protocol/packets.ts'

export interface CommandsState {
  /** Received command_output packets keyed by origin.uuid. */
  outputs: Map<string, PacketsIn['command_output']>
}

export const createCommands = (): CommandsState => ({ outputs: new Map() })
