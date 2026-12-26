// The packets in a bedrock-observer recording.
import { closeSync, openSync, readFileSync, readSync } from 'node:fs'
import { schemaOf } from '../../src/protocol/schema.ts'
import { VERSIONS } from '../../src/protocol/versions.ts'

export interface Recorded { /** to the server */ serverbound: boolean, id: number, bytes: Buffer }

const varint = (from: Buffer, start: number): [value: number, end: number] => {
  let value = 0, end = start, byte: number
  do {
    byte = from.readUInt8(end)
    value += (byte & 0x7f) * 2 ** (7 * (end++ - start))
  } while (byte >= 0x80)
  return [value, end]
}

/**
 * The version of a recording: the client's first packet has its protocol number after the packet's id. One that minecraft-data
 * does not have, such as 1.19.63, is read as the last one before it.
 */
export function versionOf (file: string): string | undefined {
  const buffer = Buffer.alloc(4096), open = openSync(file, 'r')
  let start = buffer
  try { start = buffer.subarray(0, readSync(open, buffer)) } finally { closeSync(open) }
  const first = recording(start).find(({ serverbound }) => serverbound)
  if (!first) return undefined
  const protocol = first.bytes.readInt32BE(varint(first.bytes, 0)[1])
  const last = VERSIONS.findLast(version => schemaOf(version).protocol <= protocol)
  // two versions can have one number, such as 1.19.60 and 1.19.62: the recording starts with the name
  const named = VERSIONS.find(version => version === start.toString('utf8', 1, 1 + start.readUInt8(0)))
  return named && schemaOf(named).protocol === protocol ? named : last
}

export function * recording (file: string | Buffer): Generator<Recorded> {
  const data = typeof file === 'string' ? readFileSync(file) : file
  let at = 0
  const skip = () => { const [length, end] = varint(data, at); at = end + length }
  skip() // the version
  while (at < data.length) {
    const kind = String.fromCharCode(data.readUInt8(at))
    at += 1 + 8 // and the time
    if (kind === 'L') { skip(); continue }
    const length = data.readUInt32LE(at)
    const bytes = data.subarray(at + 4, at + 4 + length)
    at += 4 + length
    yield { serverbound: kind === 'S', id: varint(bytes, 0)[0] & 0x3ff, bytes }
  }
}
