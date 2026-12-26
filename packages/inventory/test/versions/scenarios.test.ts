// From the state that the vanilla client was in, this client makes the packet that it sent, to the byte.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { suite, test } from 'node:test'
import { fromJson, toJson, versions } from '@bedrock-reference/testing'
import { setup } from '../fixtures.ts'
import { packetOf, stateOf, type ScenarioFile } from '../scenario.ts'

for (const version of versions) {
  const file = join(import.meta.dirname, '../scenarios', `${version}.json`)
  suite(version, { skip: !existsSync(file) && 'no recordings of the vanilla client' }, () => {
    if (!existsSync(file)) return
    const { items, scenarios } = fromJson(readFileSync(file, 'utf8')) as ScenarioFile
    const { wire, context } = setup(version, items)
    for (const { name, state: data, step, packet } of scenarios) {
      test(`${name}: ${toJson('args' in step ? step.args : step)}`, () => {
        const state = stateOf(data), before = toJson([...state.inventory.slots])
        const written = wire.write(packetOf(step, state, context))
        // the difference is easier to see in the packets than in the bytes
        if (written.toString('hex') !== packet) assert.deepEqual(wire.read(written), wire.read(Buffer.from(packet, 'hex')))
        assert.equal(written.toString('hex'), packet)
        assert.equal(toJson([...state.inventory.slots]), before, 'making a packet does not change the state')
      })
    }
  })
}
