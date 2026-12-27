import type { Context } from '../items.ts'
import type { PacketsOut } from '../packets.ts'

export interface CommandRequestContext {
  readonly globals: Pick<Context, 'version'>
}

const LEGACY_COMMAND_VERSION = 52

/** Formats a serverbound command_request packet for the version's schema. */
export function commandRequest (state: CommandRequestContext, { command, uuid }: { command: string, uuid: string }): PacketsOut['command_request'] {
  const { commandVersionForm, protocol } = state.globals.version
  const normalized = command.startsWith('/') ? command : `/${command}`
  const version = commandVersionForm === 'string' ? (protocol >= 2259 ? 'sameactorblockreplacementretainsitemsfix' : 'latest') : commandVersionForm === 'number' ? LEGACY_COMMAND_VERSION : undefined
  return {
    command: normalized,
    origin: { type: 'player', uuid, request_id: '', player_entity_id: 0n },
    internal: false,
    ...(version !== undefined && { version })
  }
}
