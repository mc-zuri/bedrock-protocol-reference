// A relay in front of a server, that saves the blocks it passes on. Only the server's side says what they are:
// the state of the client is made from its packets once more, without a player.
import { createRequire } from 'node:module'
import type { ConnectionOptions } from '../../../src/index.ts'
import { EYE_HEIGHT } from '../../../src/index.ts'
import type { PacketsIn, PacketsOut } from '../../../src/protocol/packets.ts'
import type { PacketIn } from '../../../src/protocol/wire.ts'
import { applyPacket, columnKey, createGlobals, createState, type ClientState } from '../../../src/state/index.ts'
import type { Running } from '../running.ts'
import { filesOf, type SentColumn, type SentColumnClass } from './columns.ts'
import { freePort } from './internal.ts'
import type { SavedWorld } from './saved.ts'

/** In ms, between two times that it saves. */
const EVERY = 2000
/** The packets that tell of blocks, and where the player is; before 1.19.80 `spawn` names the place in one of them. */
const TELLS = new Set<string>(['start_game', 'change_dimension', 'respawn', 'move_player', 'level_chunk', 'subchunk', 'update_block', 'update_block_synced', 'update_subchunk_blocks', 'network_chunk_publisher_update'])

type Changed = Array<{ x: number, z: number }>
/** The columns that a packet changes. */
export function changedBy ({ name, params }: PacketIn): Changed {
  const of = ({ x, z }: { x: number, z: number }) => ({ x: x >> 4, z: z >> 4 })
  if (name === 'level_chunk') return [{ x: (params as PacketsIn['level_chunk']).x, z: (params as PacketsIn['level_chunk']).z }]
  if (name === 'subchunk') {
    const { origin, entries, x = 0, z = 0 } = params as PacketsIn['subchunk']
    return origin && entries ? entries.map(({ dx, dz }) => ({ x: origin.x + dx, z: origin.z + dz })) : [{ x, z }]
  }
  if (name === 'update_block' || name === 'update_block_synced') {
    const { position, coordinates } = params as { position?: { x: number, z: number }, coordinates?: { x: number, z: number } }, at = position ?? coordinates
    return at ? [of(at)] : []
  }
  if (name === 'update_subchunk_blocks') {
    const { blocks, extra } = params as PacketsIn['update_subchunk_blocks']
    return [...blocks, ...extra].map(({ position }) => of(position))
  }
  return []
}

/** Keeps the world that the packets tell of, and writes what has changed in it. */
export class Keeper {
  readonly state: ClientState
  private readonly world: SavedWorld
  private readonly due = new Map<string, { dimension: number, column: SentColumn }>()
  private files: ReturnType<typeof filesOf> | undefined
  private work: Promise<void> = Promise.resolve()

  constructor (world: SavedWorld) {
    this.world = world
    this.state = createState(createGlobals(world.info.version))
  }

  hears (packet: PacketIn): void {
    if (!TELLS.has(packet.name)) return
    const { state, state: { world } } = this
    applyPacket(state, packet)
    // nobody asks for them here
    world.wanted.length = 0
    if (packet.name === 'start_game') this.files = filesOf(world.registry, world.Column as SentColumnClass)
    for (const { x, z } of changedBy(packet)) {
      const column = world.columns.get(columnKey(x, z)) as SentColumn | undefined
      // it is written also when the client has forgotten it since
      if (column) this.due.set(`${world.dimension} ${x} ${z}`, { dimension: world.dimension, column })
    }
  }

  /** Where the player is, by its eyes: the saved world begins there. */
  moved ({ x, y, z }: { x: number, y: number, z: number }, yaw: number): void {
    const { world } = this.state, column = world.columns.get(columnKey(Math.floor(x) >> 4, Math.floor(z) >> 4))
    // a server puts the player far above the world until it has found the ground
    if (column && y > column.minCY * 16 && y < column.maxCY * 16) this.world.info.at = { x, y: y - EYE_HEIGHT, z, yaw, dimension: world.dimension }
  }

  /** One column after another, with time for the ticks of the player between them. */
  save (): Promise<void> {
    this.work = this.work.then(async () => {
      for (const [key, { dimension, column }] of this.due) {
        this.due.delete(key)
        try {
          await this.world.save(dimension, column.x, column.z, this.files!.write(column))
        } catch (error) { this.state.problems.push(error as Error) }
      }
      this.world.saveInfo()
    })
    return this.work
  }
}

interface RelayPlayer { on: (<Name extends keyof PacketsIn>(event: 'clientbound', listener: (packet: PacketIn<Name>) => void) => unknown) & ((event: 'serverbound', listener: (packet: { name: string, params: object }) => void) => unknown) }
interface Relay { on: ((event: 'connect', listener: (player: RelayPlayer) => void) => unknown) & ((event: 'error', listener: (error: Error) => void) => unknown), listen: () => Promise<unknown>, close: () => Promise<unknown> }

/** Starts it in front of a server that runs, or is elsewhere; it stops that one too. */
export async function startProxy (server: Running, world: SavedWorld): Promise<Running> {
  const { version, profilesFolder, onMsaCode, ...destination } = server.connection as ConnectionOptions & { onMsaCode?: (code: object) => void }
  const { Relay }: { Relay: new (options: object) => Relay } = createRequire(import.meta.url)('bedrock-protocol'), port = await freePort()
  const relay = new Relay({ host: '127.0.0.1', port, version, offline: true, destination: { offline: true, ...destination }, profilesFolder, onMsaCode, maxPlayers: 1, enableChunkCaching: false })
  const keeper = new Keeper(world), { problems } = keeper.state
  relay.on('error', error => { problems.push(error) })
  relay.on('connect', player => {
    player.on('clientbound', packet => { keeper.hears(packet) })
    player.on('serverbound', ({ name, params }) => {
      if (name !== 'player_auth_input') return
      const { position, yaw } = params as PacketsOut['player_auth_input']
      keeper.moved(position, yaw)
    })
  })
  await relay.listen()
  const timer = setInterval(() => { void keeper.save() }, EVERY)
  return {
    connection: { host: '127.0.0.1', port, version, transport: 'raknet' },
    command: line => { server.command(line) },
    get problems () { return [...server.problems ?? [], ...problems.map(({ message }) => message)] },
    stop: async () => {
      clearInterval(timer)
      try {
        await relay.close()
        await keeper.save()
      } finally { await server.stop() }
    }
  }
}
