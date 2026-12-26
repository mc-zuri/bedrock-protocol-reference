// Keeps the world around a player: handles what the server sends, and asks for the sections and blobs that are missing.
import type { Connection } from '@bedrock-reference/core'
import { handlePacket } from './handlers/index.ts'
import { clientCacheBlobStatus, subchunkRequests } from './packets/index.ts'
import { blockName, createContext, createState, runtimeIdAt, type Context, type State } from './state.ts'
import type { PacketIn, Vec3 } from '@bedrock-reference/core'

export class WorldClient {
  readonly state: State
  readonly context: Context
  /** What could not be read. */
  readonly errors: Error[] = []
  private readonly connection: Pick<Connection, 'queue'>
  /** Packets are handled one after the other. */
  private turn: Promise<void> = Promise.resolve()

  constructor (connection: Connection, version: string) {
    this.connection = connection
    this.state = createState(version)
    this.context = createContext(version)
    connection.on('packet', ({ data }) => { this.turn = this.turn.then(() => this.handle(data)).catch((error: Error) => { this.errors.push(error) }) })
  }

  /** Ends when all packets that have come are in the state. */
  settled (): Promise<void> { return this.turn }

  private async handle (packet: PacketIn): Promise<void> {
    const { state, connection } = this
    try { await handlePacket(packet, state, this.context) } finally {
      if (state.unanswered.length) connection.queue('client_cache_blob_status', clientCacheBlobStatus(state))
      state.unanswered = []
      for (const wanted of state.wanted.splice(0)) for (const request of subchunkRequests(wanted, state)) connection.queue('subchunk_request', request)
    }
  }

  /** The name and the states of a block, such as "oak_log[pillar_axis=x]"; undefined where the server has not sent it yet. */
  blockAt (position: Vec3, layer = 0): string | undefined {
    const id = runtimeIdAt(this.state, this.context, position, layer)
    return id === undefined ? undefined : blockName(this.context, id)
  }
}
