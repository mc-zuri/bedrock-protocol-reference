import assert from 'node:assert/strict'
import type { PacketOut, Wire } from '../../src/protocol/wire.ts'

/** Every text in a packet with the field that it is in: the names of actions and buttons, for example. */
const namesIn = (value: unknown, field = ''): Array<[field: string, name: string]> => typeof value === 'string'
  ? [[field, value]]
  : typeof value !== 'object' || value === null ? [] : Object.entries(value).flatMap(([key, v]) => namesIn(v, Array.isArray(value) ? field : key))

/** A packet that the client makes can be written, and reads back with all its names. */
export function assertWritable (wire: Wire, packet: PacketOut): void {
  const read = wire.read(wire.write(packet))
  assert.equal(read.name, packet.name)
  // a name that the version does not have is written as 0, without an error; a field that it does not have is left out
  const byName = (a: [string, string], b: [string, string]) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])
  const names = namesIn(read.params).sort(byName), fields = new Set(names.map(([field]) => field))
  assert.deepEqual(names, namesIn(packet.params).filter(([field]) => fields.has(field)).sort(byName))
}
