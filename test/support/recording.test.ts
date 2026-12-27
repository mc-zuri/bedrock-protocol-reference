import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { entries, recording, versionOf } from './recording.ts'

const TIME = Buffer.alloc(8)
const text = (value: string) => Buffer.concat([Buffer.from([value.length]), Buffer.from(value)])
const packetOf = (kind: 'S' | 'C', bytes: Buffer) => {
  const length = Buffer.alloc(4)
  length.writeUInt32LE(bytes.length)
  return Buffer.concat([Buffer.from(kind), TIME, length, bytes])
}
/** request_network_settings: its id is 193, two bytes as a varint. */
const settings = (protocol: number) => { const bytes = Buffer.from([0xc1, 0x01, 0, 0, 0, 0]); bytes.writeInt32BE(protocol, 2); return packetOf('S', bytes) }
const log = Buffer.concat([Buffer.from('L'), TIME, text('a line')])

test('recording: the packets of both sides, without the lines of the log', () => {
  const data = Buffer.concat([text('1.21.42'), log, packetOf('C', Buffer.from([5, 1])), settings(748)])
  assert.deepEqual([...recording(data)].map(({ serverbound, id, bytes }) => [serverbound, id, bytes.length]), [[false, 5, 2], [true, 193, 6]])
})

test('entries: also what the log says', () => {
  const line = (value: string) => Buffer.concat([Buffer.from('L'), TIME, text(value)])
  const data = Buffer.concat([text('1.21.42'), line('{"data":{"type":"step"}}'), line('{"message":"a"}'), log, packetOf('C', Buffer.from([5, 1]))])
  assert.deepEqual([...entries(data)].map(entry => 'log' in entry ? entry.log : entry.id), [{ type: 'step' }, {}, {}, 5])
})

test('versionOf: by the protocol number, and by the name where two versions have one', t => {
  const folder = mkdtempSync(join(tmpdir(), 'recording-'))
  t.after(() => rmSync(folder, { recursive: true }))
  const file = join(folder, 'test.bin')
  const version = (name: string, ...packets: Buffer[]) => {
    writeFileSync(file, Buffer.concat([text(name), ...packets, log]))
    return versionOf(file)
  }
  assert.equal(version('1.21.42', packetOf('C', Buffer.from([5, 1])), settings(748)), '1.21.42')
  assert.equal(version('1.19.60', settings(567)), '1.19.60')
  assert.equal(version('1.19.62', settings(567)), '1.19.62')
  assert.equal(version('1.19.63', settings(568)), '1.19.62')
  assert.equal(version('1.19.60', settings(748)), '1.21.42')
  assert.equal(version('1.0.0', settings(1)), undefined)
  assert.equal(version('1.21.42', packetOf('C', Buffer.from([5, 1]))), undefined) // the client has said nothing
  assert.equal([...recording(file)].length, 1)
})
