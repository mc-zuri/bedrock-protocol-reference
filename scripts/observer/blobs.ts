// Gathers the chunk blobs of all recordings in out/blobs, for the recordings that only name them: the client keeps blobs between
// sessions. The name of a blob is the hash of its bytes, so that any recording will do, also one whose client had no cache and got the
// sections themselves.
//   node scripts/observer/blobs.ts
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import xxhash from 'xxhash-wasm'
import { Wire } from '../../src/protocol/wire.ts'
import { recording, versionOf } from '../../test/support/recording.ts'
import { DATA, GATHERED, sessions } from './session/paths.ts'

const MISS_RESPONSE = 136, SUBCHUNK = 174
const hasher = await xxhash()

/** client_cache_miss_response, which is the same on every version: the count, then the hash, the length and the bytes of each. */
function * blobsOf (bytes: Buffer): Generator<[hash: string, payload: Buffer]> {
  let at = 0
  const varint = () => {
    let value = 0, shift = 0, byte: number
    do { byte = bytes.readUInt8(at++); value += (byte & 0x7f) * 2 ** shift; shift += 7 } while (byte >= 0x80)
    return value
  }
  varint() // the id
  for (let left = varint(); left > 0; left--) {
    const hash = bytes.readBigUInt64LE(at)
    at += 8
    const length = varint()
    if (at + length > bytes.length) return // the recording is cut off here
    yield [String(hash), bytes.subarray(at, at += length)]
  }
}

/** The sections of a subchunk packet that is not of the cache. */
function * sectionsOf (bytes: Buffer, wire: Wire): Generator<[hash: string, payload: Buffer]> {
  const { params } = wire.read(bytes) as { params: { cache_enabled: boolean, entries?: Array<{ payload?: Buffer }> } }
  if (params.cache_enabled) return
  for (const { payload } of params.entries ?? []) if (payload?.length) yield [String(hasher.h64Raw(payload)), payload]
}

mkdirSync(GATHERED, { recursive: true })
const files = sessions(), wires = new Map<string, Wire>()
let added = 0, unread = 0
function keep ([hash, payload]: [hash: string, payload: Buffer]): void {
  const path = join(GATHERED, `${hash}.bin`)
  if (existsSync(path) || existsSync(join(DATA, 'blobs', `${hash}.bin`))) return
  writeFileSync(path, payload)
  added++
}
for (const { file } of files) {
  const version = versionOf(file), wire = version && (wires.get(version) ?? new Wire(version))
  if (version && wire) wires.set(version, wire)
  for (const { serverbound, id, bytes } of recording(file)) {
    if (serverbound) continue
    try {
      if (id === MISS_RESPONSE) for (const blob of blobsOf(bytes)) keep(blob)
      else if (id === SUBCHUNK && wire) for (const section of sectionsOf(bytes, wire)) keep(section)
    } catch { unread++ }
  }
}
console.log(`${added} new blobs from ${files.length} recordings${unread ? `; ${unread} packets could not be read` : ''}`)
