// Makes test/fixtures/world: columns from what the servers have sent in the e2e test, and packets by themselves from the exports of
// bedrock-protocol-tests, which has the servers write them.
//   node scripts/import.ts <the folder of RECORD> <bedrock-protocol-tests/out/full>        VERSION=1.26.70 for one version
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Wire, type AnyPacket, type PacketIn } from '../../src/protocol/wire.ts'
import { blobsIn } from '../../src/state/columns.ts'
import { createState } from '../../src/state/state.ts'
import { hashOf } from '../../src/state/world.ts'
import { cover } from '../../test/support/cover.ts'
import { toPrettyJson } from '../../test/support/json.ts'
import { recording } from '../../test/support/recording.ts'
import { versions } from '../../test/support/versions.ts'
import { blocksOf, play, readable, setup, type CaseFile, type CasePacket, type ColumnCase } from '../../test/support/world-case.ts'

const [recorded = '', exported = ''] = process.argv.slice(2)
const FIXTURES = join(import.meta.dirname, '../../test/fixtures/world')

const ALONE = new Set<string>(['update_block', 'update_block_synced', 'update_subchunk_blocks', 'block_event', 'block_entity_data', 'level_event', 'player_action', 'player_auth_input',
  'block_pick_request', 'lectern_update', 'open_sign', 'anvil_damage', 'structure_block_update', 'structure_template_data_export_request', 'structure_template_data_export_response',
  'command_block_update', 'jigsaw_structure_data', 'subchunk_request', 'client_cache_blob_status', 'client_cache_miss_response', 'network_chunk_publisher_update', 'change_dimension',
  'set_spawn_position', 'ticking_areas_load_status', 'dimension_data'])
/** Of these only what is about blocks. */
const about: Partial<Record<string, (params: Record<string, unknown>) => boolean>> = {
  level_event: ({ event }) => /block|destroy|break/.test(String(event)),
  player_action: ({ action }) => /break|destroy|block/.test(String(action)),
  player_auth_input: params => Array.isArray(params['block_action'])
}
/** Texts that are not one of a few names. */
const FREE = /name|text|command|output|data_field|nbt|hash|string/

/** The names, the yes and no, and the signs of numbers that a packet has. */
function formsOf (value: unknown, path: string): string[] {
  if (Buffer.isBuffer(value) || value === null) return []
  if (Array.isArray(value)) return [`${path} ${value.length ? 'some' : 'none'}`, ...value.flatMap(v => formsOf(v, `${path}[]`))]
  if (typeof value === 'object') return Object.entries(value).flatMap(([key, v]) => /nbt|input_data/.test(key) ? [] : formsOf(v, `${path}.${key}`))
  if (typeof value === 'number' || typeof value === 'bigint') return [`${path} ${value < 0 ? '-' : value > 0 ? '+' : '0'}`]
  return FREE.test(path.slice(path.lastIndexOf('.'))) && typeof value === 'string' ? [path] : [`${path} ${String(value as string | boolean | undefined)}`]
}

const packetOf = (hex: string, { name, params }: AnyPacket): CasePacket => ({ name, params: readable(params), hex })

function alone (version: string): CasePacket[] {
  const wire = new Wire(version), forms = new Map<string, string[]>(), read = new Map<string, AnyPacket>()
  const file = join(exported, version, 'generated-packets.bin')
  if (!existsSync(file)) return []
  for (const { bytes } of recording(file)) {
    let packet: AnyPacket
    try { packet = wire.read(bytes) } catch { continue }
    const params = packet.params as Record<string, unknown>
    if (!ALONE.has(packet.name) || bytes.length > 600 || about[packet.name]?.(params) === false) continue
    if (!wire.write(packet).equals(bytes)) continue // validate finds what is wrong: a fixture is what is right
    const hex = bytes.toString('hex')
    read.set(hex, packet)
    forms.set(hex, formsOf(params, packet.name))
  }
  return cover(forms).flatMap(hex => { const packet = read.get(hex); return packet ? [packetOf(hex, packet)] : [] }).sort((a, b) => a.name.localeCompare(b.name))
}

/** The packets of a column with only the blobs that it needs. One that another column has too may have come before. */
function cachedColumn (packets: PacketIn[], all: PacketIn[], isColumn: (packet: PacketIn) => boolean, wire: Wire): CasePacket[] {
  const own = packets.filter(isColumn), needs = new Set<string>()
  for (const { name, params } of own) {
    if (name === 'level_chunk') for (const hash of blobsIn(params)) needs.add(String(hash))
    if (name === 'subchunk') for (const entry of params.entries ?? [{ ...params, result: params.request_result }]) if (entry.result === 'success' && 'blob_id' in entry) needs.add(String(hashOf(entry.blob_id)))
  }
  const blobs = all.flatMap(({ name, params }) => name === 'client_cache_miss_response' ? params.blobs : []).filter(({ hash }) => needs.delete(String(hashOf(hash))))
  if (needs.size) throw new Error(`Blobs in no packet: ${[...needs].join()}`)
  return [...own, { name: 'client_cache_miss_response' as const, params: { blobs } }].map(packet => packetOf(wire.write(packet as AnyPacket).toString('hex'), packet))
}

async function columns (version: string, hexes: string[]): Promise<{ hashes: boolean, columns: ColumnCase[] }> {
  const wire = new Wire(version)
  const packets = hexes.flatMap(hex => { try { return [{ hex, packet: wire.read(Buffer.from(hex, 'hex')) as PacketIn }] } catch { return [] } })
  const start = packets.find(({ packet }) => packet.name === 'start_game')?.packet
  const hashes = start?.name === 'start_game' && start.params.block_network_ids_are_hashes === true
  const { globals } = setup(version, hashes)
  const made: ColumnCase[] = []
  for (const [x, z, name] of [[0, 0, 'one block'], [0, -1, 'sand that falls'], [-1, -1, 'many blocks']] as const) {
    const inside = (p: { x: number, z: number } | undefined) => p !== undefined && p.x >> 4 === x && p.z >> 4 === z
    const isColumn = ({ name, params }: PacketIn) => (name === 'level_chunk' && params.x === x && params.z === z) ||
      (name === 'subchunk' && (params.origin ? (params.entries ?? []).some(e => params.origin!.x + e.dx === x && params.origin!.z + e.dz === z) : params.x === x && params.z === z))
    const isUpdate = ({ name, params }: PacketIn) => name === 'update_subchunk_blocks' ? inside(params) : (name === 'update_block' || name === 'update_block_synced') && inside(params.position ?? params.coordinates)
    const starts = packets.flatMap(({ packet }, i) => packet.name === 'level_chunk' && isColumn(packet) ? [i] : [])
    const isCached = (i: number) => { const packet = packets[i]?.packet; return packet?.name === 'level_chunk' && packet.params.cache_enabled }
    const [first = 0, last = 0, cache = 0] = [starts[0], starts.findLast(i => !isCached(i)), starts.find(isCached)]
    const updates = packets.slice(first, last).filter(({ packet }) => isUpdate(packet))
    // what the updates find is all sent before the first of them
    const before = packets.slice(first, packets.indexOf(updates[0]!)).filter(({ packet }) => isColumn(packet))
    const again = packets.slice(last, cache).filter(({ packet }) => isColumn(packet))
    const cached = cachedColumn(packets.slice(cache, starts.find(i => i > cache)).map(p => p.packet), packets.map(p => p.packet), isColumn, wire)
    const ids = updates.flatMap(({ packet: { name, params } }) => name === 'update_block_synced' ? [BigInt.asUintN(64, BigInt(params.entity_unique_id))] : [])
    const entities = packets.flatMap(({ packet: { name, params } }) => name === 'add_entity' ? [BigInt(params.unique_id ?? params.entity_id_self ?? 0)] : []).filter(id => ids.includes(BigInt.asUintN(64, id)))
    const was = blocksOf(await play(before.map(p => p.packet), createState(globals)), { x, z })
    const is = blocksOf(await play(again.map(p => p.packet), createState(globals)), { x, z })
    const blocks = Object.fromEntries([...new Set([...Object.keys(was), ...Object.keys(is)])].filter(at => was[at] !== is[at]).map(at => [at, is[at] ?? 'air']))
    const written = (list: typeof packets) => list.map(({ hex, packet }) => packetOf(hex, packet))
    made.push({ name, column: { x, z }, packets: written(before), updates: written(updates), again: written(again), cached, entities: [...new Set(entities.map(String))], blocks })
  }
  return { hashes, columns: made }
}

mkdirSync(FIXTURES, { recursive: true })
for (const version of versions) {
  const [build = '', ...hexes] = readFileSync(join(recorded, `${version}.txt`), 'utf8').split('\n')
  const file: CaseFile = { version, build, ...await columns(version, hexes), alone: alone(version) }
  const text = toPrettyJson(file) + '\n'
  writeFileSync(join(FIXTURES, `${version}.json`), text)
  console.log(version, `${Math.round(text.length / 1024)} kB`, file.columns.map(c => `${c.packets.length}+${c.updates.length}+${c.again.length}: ${Object.keys(c.blocks).length} blocks`).join(', '), `${file.alone.length} alone`)
}
