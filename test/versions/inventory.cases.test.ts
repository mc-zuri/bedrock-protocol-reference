// The recorded cases of test/fixtures/inventory, on every version.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { suite, test } from 'node:test'
import { Wire } from '../../src/protocol/wire.ts'
import { play, setup, type CaseFile } from '../support/inventory-case.ts'
import { fromJson, toJson } from '../support/json.ts'
import { versions } from '../support/versions.ts'

const normal = (value: unknown) => fromJson(toJson(value))

for (const version of versions) {
  const folder = join(import.meta.dirname, '../fixtures/inventory', version)
  suite(version, { skip: !existsSync(folder) && 'no recordings of the vanilla client' }, () => {
    if (!existsSync(folder)) return
    const wire = new Wire(version)
    for (const file of readdirSync(folder)) {
      const { cases } = fromJson(readFileSync(join(folder, file), 'utf8')) as CaseFile
      for (const [i, { name, items, state, actions, packets, after }] of cases.entries()) {
        const title = `${file} ${i} ${name}`

        // minecraft-data reads the packets as before, and writes them to the same bytes
        test(`${title}: packets`, () => {
          setup(version, items, wire)
          for (const { name, params, hex } of packets) {
            const read = wire.read(Buffer.from(hex, 'hex'))
            assert.equal(read.name, name)
            assert.deepEqual(normal(read.params), params)
            assert.equal(wire.write(read).toString('hex'), hex)
          }
        })

        // from the state, the client makes the packet of the vanilla client, and the server's packets change the state
        if (actions) {
          test(`${title}: ${toJson(actions.map(a => a.args))}`, () => {
            const { globals } = setup(version, items, wire)
            const [sent, ...answers] = packets.map(p => wire.read(Buffer.from(p.hex, 'hex')))
            const played = play({ ...(state && { state }), actions }, after ? answers : [], globals)
            const written = wire.write(played.packet).toString('hex')
            // the difference is easier to see in the packets than in the bytes
            if (written !== packets[0]?.hex) assert.deepEqual(wire.read(Buffer.from(written, 'hex')), sent)
            assert.equal(written, packets[0]?.hex)
            if (after) assert.deepEqual(normal(played.after), after)
          })
        }
      }
    }
  })
}
