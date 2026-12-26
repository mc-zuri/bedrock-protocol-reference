// Plays recordings of bedrock-observer: every update has to fit its section, a falling block its entity, and a section that
// the server sends again the blocks that were known from its updates.
//   node scripts/world/replay.ts <recording or folder>...        VERSION=1.26.70 for one version
import { globSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { settled } from '../../src/client/clock.ts'
import type { PacketsIn } from '../../src/protocol/packets.ts'
import { Wire, type PacketIn } from '../../src/protocol/wire.ts'
import { applyPacket } from '../../src/state/handlers/index.ts'
import { createGlobals, createState } from '../../src/state/state.ts'
import { blockName, blockState, runtimeIdAt, type Waiting, type WorldState } from '../../src/state/world.ts'
import { recording, versionOf } from '../../test/support/recording.ts'
import { versions } from '../../test/support/versions.ts'

const files = process.argv.slice(2).flatMap(path => statSync(path).isDirectory() ? globSync('**/*.proxy.bin', { cwd: path }).map(file => join(path, file)) : path)

/** What is in a section: two layers of 4096 blocks. */
function sectionOf (world: WorldState, x: number, y: number, z: number): Array<number | undefined> {
  const ids: Array<number | undefined> = []
  for (let layer = 0; layer < 2; layer++) for (let i = 0; i < 4096; i++) ids.push(runtimeIdAt(world, { x: x * 16 + (i & 15), y: y * 16 + (i >> 8), z: z * 16 + ((i >> 4) & 15) }, layer))
  return ids
}

type Section = readonly [x: number, y: number, z: number]
/** The sections of a column before 1.18, which has the hash of its biomes last. */
const inColumn = ({ x, z, sub_chunk_count: count, highest_subchunk_count: highest }: PacketsIn['level_chunk']): Section[] =>
  highest === undefined && count > 0 ? Array.from({ length: count }, (_, y) => [x, y, z]) : []
const placesOf = (waiting: Waiting): Section[] => waiting.kind === 'column' ? inColumn(waiting.packet) : [[waiting.x, waiting.y, waiting.z]]
function sectionsOf ({ name, params }: PacketIn): Section[] {
  if (name === 'level_chunk') return inColumn(params)
  if (name !== 'subchunk') return []
  const { origin, entries } = params
  if (!origin || !entries) return params.request_result === 'success' ? [[params.x ?? 0, params.y ?? 0, params.z ?? 0]] : []
  return entries.flatMap(e => e.result === 'success' ? [[origin.x + e.dx, origin.y + e.dy, origin.z + e.dz] as const] : [])
}

interface Result { files: number, columns: number, sections: number, again: number, changed: number, differs: number, updates: number, outside: number, falling: number, unknown: number, /** the client had their blobs from an earlier session */ waiting: number, errors: Map<string, number>, blocks: Map<string, number> }

async function play (file: string, version: string, r: Result): Promise<void> {
  const wire = new Wire(version), state = createState(createGlobals(version)), { world } = state, entities = new Set<bigint>(), falling = new Set<bigint>()
  /** The sections with updates since they came. */
  const touched = new Set<string>(), known = new Set<string>()
  const problem = (error: unknown) => { const text = (error as Error).message.slice(0, 110); r.errors.set(text, (r.errors.get(text) ?? 0) + 1) }
  const names = new Set(['start_game', 'item_registry', 'level_chunk', 'subchunk', 'client_cache_miss_response', 'update_block', 'update_block_synced', 'update_subchunk_blocks', 'block_entity_data', 'block_event', 'level_event', 'change_dimension', 'network_chunk_publisher_update', 'add_entity'])
  for (const { serverbound, bytes } of recording(file)) {
    if (serverbound) continue
    let packet: PacketIn
    try { packet = wire.read(bytes) as PacketIn } catch { continue }
    const { name, params } = packet
    if (!names.has(name)) continue
    if (name === 'add_entity') entities.add(BigInt(params.unique_id ?? 0))
    const before = new Map<string, Array<number | undefined>>()
    // with the cache a section can wait for its blob: it is read with the blobs that come later
    const at = [...sectionsOf(packet), ...(name === 'client_cache_miss_response' ? world.waiting.flatMap(placesOf) : [])]
    for (const [x, y, z] of at) {
      const key = `${x} ${y} ${z}`
      if (known.has(key) && world.columns.has(`${x} ${z}`) && (touched.has(key) || r.again - r.changed < 300)) before.set(key, sectionOf(world, x, y, z))
    }
    applyPacket(state, packet)
    if (state.problems.length) { state.problems.splice(0).forEach(problem); continue }
    if (name === 'change_dimension') { known.clear(); touched.clear() }
    if (name === 'level_chunk') r.columns++
    const waits = new Set(world.waiting.flatMap(placesOf).map(place => place.join(' ')))
    for (const [x, y, z] of at) {
      const key = `${x} ${y} ${z}`, was = before.get(key)
      if (waits.has(key)) continue
      r.sections++
      if (was) {
        r.again++
        if (touched.has(key)) r.changed++
        const is = sectionOf(world, x, y, z), other = is.findIndex((id, i) => id !== was[i])
        if (other >= 0) { r.differs++; const text = `${touched.has(key) ? 'updated' : 'not updated'}: ${blockName(world, was[other]!)} -> ${blockName(world, is[other]!)}`; r.blocks.set(text, (r.blocks.get(text) ?? 0) + 1) }
      }
      known.add(key); touched.delete(key)
    }
    if (name === 'update_block' || name === 'update_block_synced') {
      const p = params.position ?? params.coordinates
      r.updates++
      if (p) touched.add(`${p.x >> 4} ${p.y >> 4} ${p.z >> 4}`)
      try { blockState(world, params.block_runtime_id) } catch { r.unknown++ }
    }
    if (name === 'update_block_synced') falling.add(BigInt.asIntN(64, BigInt(params.entity_unique_id)))
    if (name === 'update_subchunk_blocks') {
      for (const { position: p, runtime_id: id } of [...params.blocks, ...params.extra]) {
        r.updates++
        touched.add(`${p.x >> 4} ${p.y >> 4} ${p.z >> 4}`)
        if ((p.x & ~15) !== params.x || (p.y & ~15) !== params.y || (p.z & ~15) !== params.z) r.outside++
        try { blockState(world, id) } catch { r.unknown++ }
      }
    }
  }
  await settled()
  state.problems.forEach(problem)
  r.waiting += world.waiting.length
  r.falling += [...falling].filter(id => entities.has(id)).length
}

const byVersion = Map.groupBy(files, file => { try { return versionOf(file) } catch { return undefined } })
for (const version of versions) {
  const mine = byVersion.get(version)
  if (!mine) continue
  const r: Result = { files: 0, columns: 0, sections: 0, again: 0, changed: 0, differs: 0, updates: 0, outside: 0, falling: 0, unknown: 0, waiting: 0, errors: new Map(), blocks: new Map() }
  for (const file of mine) { r.files++; try { await play(file, version, r) } catch (error) { if (!(error instanceof RangeError)) throw error /* the recording ends within a packet */ } }
  const { errors, blocks, ...counts } = r
  console.log(version, JSON.stringify(counts), [...errors].slice(0, 3).map(([text, n]) => `\n    ${n}x ${text}`).join(''), [...blocks].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([text, n]) => `\n    ${n}x ${text}`).join(''))
}
