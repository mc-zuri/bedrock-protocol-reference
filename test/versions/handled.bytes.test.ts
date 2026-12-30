// Real packets of the server for each handler: how they are read, that they are written as they came, and that the handler takes them.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { suite, test } from 'node:test'
import type { PacketIn } from '../../src/protocol/wire.ts'
import { applyPacket } from '../../src/state/handlers/index.ts'
import { createState } from '../../src/state/state.ts'
import { fromJson, toJson } from '../support/json.ts'
import { versions } from '../support/versions.ts'
import { readable, setup, type CasePacket } from '../support/world-case.ts'

for (const version of versions) {
  const file = join(import.meta.dirname, '../fixtures/handled', `${version}.json`)
  if (!existsSync(file)) continue
  const { packets } = fromJson(readFileSync(file, 'utf8')) as { packets: CasePacket[] }
  suite(version, () => {
    const { wire, globals } = setup(version, true)
    for (const [i, { name, params, hex }] of packets.entries()) test(`${name} ${i}`, () => {
      const bytes = Buffer.from(hex, 'hex'), packet = wire.read(bytes), state = createState(globals)
      assert.equal(packet.name, name)
      // as JSON: what is not there and what is undefined are the same
      assert.deepEqual(fromJson(toJson(readable(packet.params))), params)
      assert.deepEqual(wire.write(packet), bytes)
      applyPacket(state, packet as PacketIn)
      assert.deepEqual(state.problems, [])
    })
  })
}
