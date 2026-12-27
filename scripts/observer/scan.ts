// Scans bedrock-observer *.proxy.bin recordings against minecraft-data to find decode errors and byte round-trip mismatches.
//   node scripts/observer/scan.ts <folder-or-file>... [--limit=20]
import { closeSync, globSync, openSync, readdirSync, readSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { schemaOf } from '../../src/protocol/schema.ts'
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

interface Issue { count: number, sample: string, file: string }
const readErrors = new Map<string, Issue>()
const writeErrors = new Map<string, Issue>()
const wires = new Map<BedrockVersion, Wire>()

let totalPackets = 0, skippedFiles = 0, fileIndex = 0
console.log(`Found ${selected.length} files to scan...`)
for (const file of selected) {
  fileIndex++
  if (fileIndex % 200 === 0) console.error(`  [${fileIndex}/${selected.length}] ${totalPackets} packets, ${readErrors.size} read errs, ${writeErrors.size} write errs`)
  const version = versionFromPath(file)
  if (!version) { skippedFiles++; continue }
  let wire = wires.get(version)
  if (!wire) { wire = new Wire(version); wires.set(version, wire) }
  for (const { bytes, id, serverbound } of recording(file)) {
    totalPackets++
    let packet
    try {
      packet = wire.read(bytes)
    } catch (error) {
      const msg = (error as Error).message.split('\n')[0] ?? String(error)
      const key = `${version} id=${id} ${serverbound ? 'C->S' : 'S->C'} ${msg.slice(0, 90)}`
      const prev = readErrors.get(key)
      if (prev) prev.count++
      else readErrors.set(key, { count: 1, sample: bytes.subarray(0, 48).toString('hex'), file: relative(paths[0]!, file) || file })
      continue
    }
    if (packet.name === 'start_game' && 'itemstates' in packet.params && Array.isArray(packet.params.itemstates)) {
      const shield = packet.params.itemstates.find(i => i.name === 'minecraft:shield')
      if (shield) wire.setShieldId(shield.runtime_id)
    }
    if (packet.name === 'item_registry') {
      const shield = packet.params.itemstates.find(i => i.name === 'minecraft:shield')
      if (shield) wire.setShieldId(shield.runtime_id)
    }
    try {
      const written = wire.write(packet)
      if (!written.equals(bytes)) {
        const key = `${version} ${packet.name} ${serverbound ? 'C->S' : 'S->C'} bytes-differ (${bytes.length} vs ${written.length})`
        const prev = writeErrors.get(key)
        if (prev) prev.count++
        else writeErrors.set(key, { count: 1, sample: `in=${bytes.subarray(0, 40).toString('hex')} out=${written.subarray(0, 40).toString('hex')}`, file: relative(paths[0]!, file) || file })
      }
    } catch (error) {
      const msg = (error as Error).message.split('\n')[0] ?? String(error)
      const key = `${version} ${packet.name} ${serverbound ? 'C->S' : 'S->C'} write-throw ${msg.slice(0, 90)}`
      const prev = writeErrors.get(key)
      if (prev) prev.count++
      else writeErrors.set(key, { count: 1, sample: bytes.subarray(0, 48).toString('hex'), file: relative(paths[0]!, file) || file })
    }
  }
}

console.log(`Scanned ${selected.length} files (${skippedFiles} skipped), ${totalPackets} packets`)
console.log(`\nRead errors (${readErrors.size} distinct):`)
for (const [key, { count, sample, file }] of [...readErrors.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 40)) {
  console.log(`  [${count}x] ${key}\n      file=${file} hex=${sample}`)
}
console.log(`\nWrite / round-trip diffs (${writeErrors.size} distinct):`)
for (const [key, { count, sample, file }] of [...writeErrors.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 40)) {
  console.log(`  [${count}x] ${key}\n      file=${file} ${sample}`)
}
