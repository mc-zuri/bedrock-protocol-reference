// The packets in a bedrock-observer recording.
import { closeSync, openSync, readFileSync, readSync } from 'node:fs'
import { schemaOf } from '../../src/protocol/schema.ts'
import { VERSIONS } from '../../src/protocol/versions.ts'

export interface Recorded { /** in nanoseconds */ time: number, /** to the server */ serverbound: boolean, id: number, bytes: Buffer }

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

/** What the observer writes between the packets: the steps, where a case starts and ends, and so on. */
export interface Logged { log: Readonly<Record<string, unknown>> }

/** The packets and the log, in the order of the recording. */
export function * entries (file: string | Buffer): Generator<Recorded | Logged> {
  const data = typeof file === 'string' ? readFileSync(file) : file
  let at = 0
  const text = () => { const [length, end] = varint(data, at); at = end + length; return data.toString('utf8', end, at) }
  text() // the version
  while (at < data.length) {
    const kind = String.fromCharCode(data.readUInt8(at))
    const time = Number(data.readBigUInt64LE(at + 1))
    at += 1 + 8
    if (kind === 'L') { yield { log: dataOf(text()) }; continue }
    const length = data.readUInt32LE(at)
    const bytes = data.subarray(at + 4, at + 4 + length)
    at += 4 + length
    yield { time, serverbound: kind === 'S', id: varint(bytes, 0)[0] & 0x3ff, bytes }
  }
}

/** A line that is not JSON, such as one that is cut off, says nothing. */
function dataOf (line: string): Logged['log'] {
  try { return (JSON.parse(line) as { data?: Logged['log'] }).data ?? {} } catch { return {} }
}

export function * recording (file: string | Buffer): Generator<Recorded> {
  for (const entry of entries(file)) if ('bytes' in entry) yield entry
}
