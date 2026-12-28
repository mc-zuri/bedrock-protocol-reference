// Reads every packet of bedrock-observer recordings and writes it back: the bytes have to be the same.
//   node scripts/observer/scan.ts <folder-or-file>... [--limit=20] [--sample=1]
// known-bytes.json has the ones that are not, each with its reason. Any other one ends it with an error.
import { closeSync, globSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { enumOf, findField, schemaOf } from '../../src/protocol/schema.ts'
import { Wire } from '../../src/protocol/wire.ts'
import { VERSIONS, type BedrockVersion } from '../../src/protocol/versions.ts'
import { recording } from '../../test/support/recording.ts'

const args = process.argv.slice(2)
const limitArg = args.find(a => a.startsWith('--limit='))
const limit = limitArg ? Number(limitArg.slice('--limit='.length)) : 0
const sampleArg = args.find(a => a.startsWith('--sample='))
const samplePerCat = sampleArg ? Number(sampleArg.slice('--sample='.length)) : 0
const paths = args.filter(a => !a.startsWith('--'))
if (!paths.length) {
  console.error('Usage: node scripts/observer/scan.ts <folder-or-file>... [--limit=N] [--sample=N]')
  process.exit(1)
}

const varint = (from: Buffer, start: number): [value: number, end: number] => {
  let value = 0, end = start, byte: number
  do {
    byte = from.readUInt8(end)
    value += (byte & 0x7f) * 2 ** (7 * (end++ - start))
  } while (byte >= 0x80)
  return [value, end]
}

/** Reads the protocol version only from recordings that actually start with login (1) or request_network_settings (193). */
function handshakeVersion (file: string): BedrockVersion | undefined {
  const buffer = Buffer.alloc(4096), open = openSync(file, 'r')
  let start = buffer
  try { start = buffer.subarray(0, readSync(open, buffer)) } finally { closeSync(open) }
  const first = recording(start).find(({ serverbound }) => serverbound)
  if (!first || (first.id !== 1 && first.id !== 193)) return undefined
  const protocol = first.bytes.readInt32BE(varint(first.bytes, 0)[1])
  const last = VERSIONS.findLast(v => schemaOf(v).protocol <= protocol)
  const header = start.toString('utf8', 1, 1 + start.readUInt8(0))
  const named = VERSIONS.find(v => v === header)
  return named && schemaOf(named).protocol === protocol ? named : last
}

const buildCache = new Map<string, BedrockVersion | undefined>()

/** Resolves the exact BedrockVersion for a recording using its own handshake or a sibling handshake in the same build folder. */
function versionFromPath (file: string): BedrockVersion | undefined {
  const direct = handshakeVersion(file)
  if (direct) return direct
  const match = /^(.*?[\\/]\d+\.\d+\.\d+(?:\.\d+)?)[\\/]/.exec(file)
  const buildDir = match?.[1] ?? dirname(file)
  if (buildCache.has(buildDir)) return buildCache.get(buildDir)
  // Check smoke/ first, then first file in each category subfolder (avoids expensive recursive glob)
  const subdirs = readdirSync(buildDir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name)
  subdirs.sort((a, b) => (a === 'smoke' ? -1 : b === 'smoke' ? 1 : a.localeCompare(b)))
  for (const sub of subdirs) {
    const dir = join(buildDir, sub)
    for (const entry of readdirSync(dir)) {
      if (!entry.endsWith('.proxy.bin')) continue
      const found = handshakeVersion(join(dir, entry))
      if (found) { buildCache.set(buildDir, found); return found }
      break
    }
  }
  const m = /(\d+\.\d+\.\d+)(?:\.\d+)?$/.exec(buildDir)
  let fallback: BedrockVersion | undefined
  if (m?.[1]) {
    const [major, minor, patch = 0] = m[1].split('.').map(Number)
    fallback = VERSIONS.find(v => {
      const [a, b, c = 0] = v.split('.').map(Number)
      return a === major && b === minor && (c === patch || c === patch + 1)
    }) ?? VERSIONS.filter(v => {
      const [a, b, c = 0] = v.split('.').map(Number)
      return a === major && b === minor && c <= patch
    }).at(-1)
  }
  buildCache.set(buildDir, fallback)
  return fallback
}

function collectSampled (root: string, perCat: number): string[] {
  const out: string[] = []
  for (const build of readdirSync(root, { withFileTypes: true })) {
    if (!build.isDirectory()) continue
    const buildPath = join(root, build.name)
    for (const cat of readdirSync(buildPath, { withFileTypes: true })) {
      if (!cat.isDirectory()) continue
      if (cat.name.includes('~retry') || /_(0[1-9]|[12]\d|3[01])$/.test(cat.name)) continue
      const catPath = join(buildPath, cat.name)
      let n = 0
      for (const entry of readdirSync(catPath)) {
        if (!entry.endsWith('.proxy.bin')) continue
        out.push(join(catPath, entry))
        if (++n >= perCat) break
      }
    }
  }
  return out
}

const files = samplePerCat > 0
  ? paths.flatMap(p => statSync(p).isDirectory() ? collectSampled(p, samplePerCat) : [p])
  : paths.flatMap(p => statSync(p).isDirectory() ? globSync('**/*.proxy.bin', { cwd: p }).map(f => join(p, f)) : [p])
const selected = limit > 0 ? files.slice(0, limit) : files

/** What is wrong with a packet of a version, by "<version> <packet> read|write". */
interface Issue { count: number, says: string, file: string, hex: string }
const issues = new Map<string, Issue>(), seen = new Set<string>()
const wires = new Map<BedrockVersion, { wire: Wire, names: Map<number, string> }>()

function wireOf (version: BedrockVersion): { wire: Wire, names: Map<number, string> } {
  let known = wires.get(version)
  if (!known) {
    const names = enumOf(findField(schemaOf(version).types['mcpe_packet'], 'name'))
    known = { wire: new Wire(version), names: new Map(Object.entries(names).map(([id, name]) => [Number(id), name])) }
    wires.set(version, known)
  }
  return known
}

const firstLine = (error: unknown): string => (error instanceof Error ? error.message : String(error)).split('\n')[0]!.slice(0, 120)

let packets = 0, skipped = 0
console.log(`${selected.length} recordings`)
for (const [i, file] of selected.entries()) {
  if (i && i % 200 === 0) console.error(`  ${i} of ${selected.length}: ${packets} packets, ${issues.size} mismatches`)
  const version = versionFromPath(file)
  if (!version) { skipped++; continue }
  const { wire, names } = wireOf(version)
  const add = (name: string, way: 'read' | 'write', says: string, bytes: Buffer): void => {
    const key = `${version} ${name} ${way}`, issue = issues.get(key)
    if (issue) issue.count++
    else issues.set(key, { count: 1, says, file, hex: bytes.subarray(0, 48).toString('hex') })
  }
  for (const { bytes, id } of recording(file)) {
    packets++
    const name = names.get(id) ?? `packet_${id}`
    seen.add(`${version} ${name}`)
    let packet
    try { packet = wire.read(bytes) } catch (error) { add(name, 'read', firstLine(error), bytes); continue }
    if ((packet.name === 'start_game' || packet.name === 'item_registry') && 'itemstates' in packet.params) {
      const shield = packet.params.itemstates?.find(item => item.name === 'minecraft:shield')
      if (shield) wire.setShieldId(shield.runtime_id)
    }
    try {
      const written = wire.write(packet)
      if (written.equals(bytes)) continue
      const at = bytes.findIndex((byte, n) => byte !== written[n])
      add(name, 'write', `${bytes.length} bytes, written ${written.length}, first other one at ${at < 0 ? bytes.length : at}`, bytes)
    } catch (error) { add(name, 'write', firstLine(error), bytes) }
  }
}

const known = JSON.parse(readFileSync(join(import.meta.dirname, 'known-bytes.json'), 'utf8')) as Record<string, string>
const found = [...issues.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
const unknown = found.filter(key => !(key in known))
for (const key of unknown) {
  const { count, says, file, hex } = issues.get(key)!
  console.log(`NEW ${key}: ${count} times, ${says}\n    ${file}\n    ${hex}`)
}
for (const key of Object.keys(known)) if (!issues.has(key) && seen.has(key.replace(/ \w+$/, ''))) console.log(`GONE ${key}: it can leave known-bytes.json`)
console.log(`${packets} packets of ${selected.length - skipped} recordings, ${skipped} skipped: ${found.length - unknown.length} known mismatches, ${unknown.length} new`)
if (unknown.length || !packets) process.exitCode = 1
