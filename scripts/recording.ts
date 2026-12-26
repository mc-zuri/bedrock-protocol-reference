// The packets in a bedrock-observer recording.
import { readFileSync } from 'node:fs'

export interface Recorded { /** to the server */ serverbound: boolean, id: number, bytes: Buffer }

export function * recording (file: string): Generator<Recorded> {
  const data = readFileSync(file)
  let at = 0
  const varint = (from: Buffer, start: number): [value: number, end: number] => {
    let value = 0
    for (let shift = 0, i = start; ; shift += 7) {
      const byte = from.readUInt8(i++)
      value += (byte & 0x7f) * 2 ** shift
      if (byte < 0x80) return [value, i]
    }
  }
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
