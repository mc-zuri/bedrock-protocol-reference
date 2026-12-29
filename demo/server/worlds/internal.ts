// A server without a game: it sends a world, and the player can look and walk in it. The world never changes.
import { createSocket } from 'node:dgram'
import { createRequire } from 'node:module'
import prismarineChunk from 'prismarine-chunk'
import prismarineRegistry, { type ItemState, type Registry } from 'prismarine-registry'
import { EYE_HEIGHT } from '../../../src/index.ts'
import type { PacketsOut, Vec3 } from '../../../src/protocol/packets.ts'
import type { Running } from '../running.ts'
import { blankPackets } from './blank.ts'
import type { Blobs, SentColumn, SentColumnClass } from './columns.ts'
import type { Source } from './source.ts'

/** In columns. */
const RADIUS = 8
/** In ticks: it is always midday. */
const NOON = 6000

interface Player {
  on: <Name extends keyof PacketsOut>(name: Name | 'join' | 'close', listener: (packet: PacketsOut[Name]) => void) => unknown
  queue: (name: string, params: object) => void
}
interface OwnServer {
  on: ((event: 'connect', listener: (player: Player) => void) => unknown) & ((event: 'error', listener: (error: Error) => void) => unknown)
  listen: () => Promise<unknown>
  close: () => Promise<unknown>
}
type FullRegistry = Registry & { supportFeature: (name: string) => boolean, writeItemStates: () => ItemState[] }

/** A UDP port of this computer that nothing uses. */
export const freePort = (): Promise<number> => new Promise((resolve, reject) => {
  const socket = createSocket('udp4').once('error', reject)
  socket.bind(0, '127.0.0.1', () => {
    const { port } = socket.address()
    socket.close(() => { resolve(port) })
  })
})

export interface InternalOptions { version: string, hashes: boolean, source: (registry: Registry, Column: SentColumnClass) => Source }

export async function startInternal ({ version, hashes, source }: InternalOptions): Promise<Running> {
  const registry = prismarineRegistry(`bedrock_${version}`) as FullRegistry, blank = blankPackets(version), itemPacket = registry.supportFeature('itemRegistryPacket')
  const itemstates = registry.writeItemStates()
  registry.handleStartGame({ itemstates, block_network_ids_are_hashes: hashes })
  const Column = prismarineChunk(registry) as SentColumnClass, world = source(registry, Column)
  const { Server }: { Server: new (options: object) => OwnServer } = createRequire(import.meta.url)('bedrock-protocol'), port = await freePort()
  const problems: string[] = []
  const server = new Server({ host: '127.0.0.1', port, version, offline: true, maxPlayers: 1 })
  server.on('error', error => { problems.push(error.message) })
  server.on('connect', player => {
    const send = (name: string, filled: object) => { player.queue(name, blank(name, filled as Record<string, unknown>)) }
    const visit = new Visit(send, world, version)
    let packs = 0
    player.on('join', () => { send('resource_packs_info', {}) })
    player.on('resource_pack_client_response', () => {
      packs++
      if (packs === 1) send('resource_pack_stack', { game_version: '*' })
      if (packs !== 2) return
      const { start, dimension } = world, eyes = { x: start.x, y: start.y + EYE_HEIGHT, z: start.z }, feet = { x: Math.floor(start.x), y: Math.floor(start.y), z: Math.floor(start.z) }
      send('start_game', {
        entity_id: 1n, runtime_entity_id: 1n, dimension, itemstates, block_network_ids_are_hashes: hashes,
        // it digs nothing: nobody would say that the block is gone
        player_gamemode: 'adventure', world_gamemode: 'adventure',
        // 1.16.201 calls it `spawn`
        player_position: eyes, spawn: eyes, rotation: { x: 0, z: start.yaw }, spawn_position: feet,
        engine: version, game_version: '*', level_id: 'demo', world_name: 'demo', movement_authority: 'server'
      })
      if (itemPacket) send('item_registry', { itemstates })
      // a server is never silent: a relay passes the first columns on with the next packet
      const clock = setInterval(() => { send('set_time', { time: NOON }) }, 1000)
      player.on('close', () => { clearInterval(clock) })
      visit.started = true
      visit.look()
    })
    player.on('client_cache_status', ({ enabled }) => { visit.cache = enabled })
    player.on('request_chunk_radius', ({ chunk_radius: asked }) => {
      visit.radius = Math.max(1, Math.min(RADIUS, asked))
      send('chunk_radius_update', { chunk_radius: visit.radius })
      visit.look()
    })
    player.on('player_auth_input', ({ position }) => { visit.moved(position) })
    player.on('subchunk_request', packet => { visit.sections(packet).catch(fail) })
    player.on('client_cache_blob_status', ({ missing }) => { visit.blobs(missing) })
  })
  const fail = (error: Error) => { problems.push(error.message) }
  await server.listen()
  return {
    connection: { host: '127.0.0.1', port, version, transport: 'raknet' },
    command: () => { throw new Error('The internal server has no console') },
    problems,
    stop: async () => { await server.close() }
  }
}

/** Protodef has a 64 bit number as a bigint or as its two halves. */
const keyOf = (hash: unknown) => String(typeof hash === 'object' && hash !== null ? hash.valueOf() : hash)

/** What one player has been sent. */
class Visit {
  cache = false
  radius = 0
  started = false
  private spawned = false
  private readonly send: (name: string, filled: object) => void
  private readonly world: Source
  private readonly version: { sections: 'column' | 'one' | 'many', /** Whether the field is their number: from 1.19.20 to 1.26.20 it is the index of the highest. */ counts: boolean, /** From 1.26.40 it says by being there that the client has to ask. */ optional: boolean, wrapped: boolean }
  private readonly kept = new Map<string, { buffer: Buffer }>()
  private readonly sent = new Map<string, { x: number, z: number }>()
  private readonly store: Blobs = { get: hash => this.kept.get(keyOf(hash)), set: (hash, blob) => this.kept.set(keyOf(hash), blob), has: hash => this.kept.has(keyOf(hash)) }
  private center: { x: number, z: number }
  private position: Vec3
  private work: Promise<void> = Promise.resolve()

  constructor (send: Visit['send'], world: Source, version: string) {
    this.send = send
    this.world = world
    const { x, z } = world.start, since = (first: string) => version.localeCompare(first, 'en', { numeric: true }) >= 0
    this.position = world.start
    this.center = { x: Math.floor(x) >> 4, z: Math.floor(z) >> 4 }
    this.version = { sections: !since('1.18.0') ? 'column' : since('1.18.11') ? 'many' : 'one', counts: !since('1.19.20') || since('1.26.30'), optional: since('1.26.40'), wrapped: Array.isArray(blankPackets(version)('level_chunk', { cache_enabled: true })['blobs']) === false }
  }

  moved (position: Vec3): void {
    this.position = position
    const x = Math.floor(position.x) >> 4, z = Math.floor(position.z) >> 4
    if (!this.spawned || (x === this.center.x && z === this.center.z)) return
    this.center = { x, z }
    this.look()
  }

  /** Sends the columns around the player that it does not have, the nearest ones first. */
  look (): void {
    if (!this.started || !this.radius) return
    const { center, radius, position: { x, y, z } } = this
    this.send('network_chunk_publisher_update', { coordinates: { x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) }, radius: radius * 16 })
    // the client has forgotten these
    for (const [key, at] of this.sent) if (Math.max(Math.abs(at.x - center.x), Math.abs(at.z - center.z)) > radius + 1) this.sent.delete(key)
    const around = Array.from({ length: (radius * 2 + 1) ** 2 }, (_, i) => ({ x: center.x - radius + i % (radius * 2 + 1), z: center.z - radius + Math.floor(i / (radius * 2 + 1)) }))
    const far = (at: { x: number, z: number }) => Math.hypot(at.x - center.x, at.z - center.z)
    const due = around.filter(at => far(at) <= radius && !this.sent.has(`${at.x} ${at.z}`)).sort((a, b) => far(a) - far(b))
    for (const at of due) this.sent.set(`${at.x} ${at.z}`, at)
    this.work = this.work.then(async () => {
      for (const at of due) if (this.sent.get(`${at.x} ${at.z}`) === at) await this.column(at.x, at.z)
      if (this.version.sections === 'column') this.spawn()
    })
  }

  private spawn (): void {
    if (this.spawned) return
    this.spawned = true
    this.send('play_status', { status: 'player_spawn' })
  }

  private async column (x: number, z: number): Promise<void> {
    const column = await this.world.column(x, z)
    if (!column) return
    const { cache, version } = this, { blobs, payload } = cache ? await column.networkEncode(this.store) : { blobs: [], payload: await column.networkEncodeNoCache() }
    const hashes = blobs.map(({ hash }) => hash), highest = highestOf(column) + (version.counts ? 1 : 0)
    this.send('level_chunk', {
      x, z, dimension: this.world.dimension, cache_enabled: cache, payload, blobs: version.wrapped ? { hashes } : hashes,
      sub_chunk_count: version.sections === 'column' ? cache ? hashes.length - 1 : column.sections.length : version.optional ? 0 : version.sections === 'one' ? -1 : -2,
      ...(version.sections === 'many' && { highest_subchunk_count: highest })
    })
  }

  async sections (packet: PacketsOut['subchunk_request']): Promise<void> {
    const { origin, dimension } = packet, requests = packet.requests?.map(at => 'dx' in at ? at : { dx: at.x, dy: at.y, dz: at.z }), { x: ox, y: oy, z: oz } = origin ?? packet as unknown as Vec3
    if (!requests) {
      const { result, payload, blob_id } = await this.section(ox, oy, oz)
      this.send('subchunk', { cache_enabled: this.cache, dimension, x: ox, y: oy, z: oz, data: payload, request_result: result, blob_id, heightmap_type: 'no_data' })
    } else {
      const entries = []
      for (const { dx, dy, dz } of requests) entries.push({ dx, dy, dz, ...await this.section(ox + dx, oy + dy, oz + dz), heightmap_type: 'no_data', render_heightmap_type: 'no_data' })
      this.send('subchunk', { cache_enabled: this.cache, dimension, origin, entries })
    }
    // the client falls when it does not have what it stands on
    const { start } = this.world, own = { x: Math.floor(start.x) >> 4, z: Math.floor(start.z) >> 4 }
    if ((requests ?? [{ dx: 0, dz: 0 }]).some(({ dx, dz }) => ox + dx === own.x && oz + dz === own.z)) this.spawn()
  }

  private async section (x: number, y: number, z: number): Promise<{ result: string, payload: Buffer, blob_id: bigint }> {
    const column = await this.world.column(x, z), nothing = { payload: Buffer.alloc(0), blob_id: 0n }
    if (!column) return { result: 'chunk_not_found', ...nothing }
    if (y < column.minCY || y >= column.maxCY) return { result: 'y_index_out_of_bounds', ...nothing }
    // 1.18.0 has no name for it: a section is made
    if (!column.getSectionAtIndex(y) && this.version.sections === 'one') column.setBlockStateId({ x: 0, y: y * 16, z: 0 }, this.world.air)
    if (!column.getSectionAtIndex(y)) return { result: 'success_all_air', ...nothing }
    if (!this.cache) return { result: 'success', payload: await column.networkEncodeSubChunkNoCache(y), blob_id: 0n }
    const [hash, payload] = await column.networkEncodeSubChunk(y, this.store)
    return { result: 'success', payload, blob_id: hash }
  }

  blobs (missing: readonly unknown[]): void {
    const found = missing.flatMap(hash => { const blob = this.kept.get(keyOf(hash)); return blob ? [{ hash, payload: blob.buffer }] : [] })
    if (found.length) this.send('client_cache_miss_response', { blobs: found })
  }
}

/** The index of the highest section that has blocks, from the lowest one. */
function highestOf (column: SentColumn): number {
  for (let y = column.maxCY - 1; y > column.minCY; y--) if (column.getSectionAtIndex(y)) return y - column.minCY
  return 0
}
