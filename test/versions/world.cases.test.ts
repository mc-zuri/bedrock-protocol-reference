// What the server of each version has sent: the packets read and write the same, and the blocks are the ones that it has.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { suite, test } from 'node:test'
import { createState } from '../../src/state/state.ts'
import { fromJson, toJson } from '../support/json.ts'
import { versions } from '../support/versions.ts'
import { blocksOf, play, readable, setup, type CaseFile, type CasePacket } from '../support/world-case.ts'

for (const version of versions) {
  suite(version, () => {
    const file = fromJson(readFileSync(join(import.meta.dirname, `../fixtures/world/${version}.json`), 'utf8')) as CaseFile
    const { wire, globals } = setup(version, file.hashes)
    const read = (packets: CasePacket[]) => packets.map(({ hex }) => wire.read(Buffer.from(hex, 'hex')))
    const same = (packets: CasePacket[]) => {
      for (const { hex, name, params } of packets) {
        const packet = wire.read(Buffer.from(hex, 'hex'))
        assert.deepEqual({ name: packet.name, params: fromJson(toJson(readable(packet.params))) }, { name, params })
        assert.equal(wire.write(packet).toString('hex'), hex)
      }
    }

    for (const [name, packets] of Map.groupBy(file.alone, p => p.name)) test(`packets: ${name}`, () => same(packets))

    for (const { name, column, packets, updates, again, cached, entities, blocks } of file.columns) {
      test(`packets: ${name}`, () => same([...packets, ...updates, ...again, ...cached]))
      test(`blocks: ${name}`, async () => {
        const state = await play(read(packets), createState(globals))
        const was = blocksOf(state, column)
        await play(read(updates), state)
        const is = blocksOf(state, column)
        const changed = [...new Set([...Object.keys(was), ...Object.keys(is)])].filter(at => was[at] !== is[at])
        assert.deepEqual(Object.fromEntries(changed.map(at => [at, is[at] ?? 'air'])), blocks)
        assert.deepEqual(blocksOf(await play(read(again), createState(globals)), column), is, 'sent again')
        assert.deepEqual(blocksOf(await play(read(cached), createState(globals)), column), is, 'from the cache')
        for (const id of state.world.falling.keys()) assert.ok(entities.includes(String(id)), `no entity ${id} in ${entities.join(', ')}`)
      })
      test(`the updates are of their section: ${name}`, () => {
        for (const { name, params } of read(updates)) {
          if (name !== 'update_subchunk_blocks') continue
          const { x, y, z, blocks, extra } = params
          for (const { position } of [...blocks, ...extra]) assert.deepEqual({ x: position.x & ~15, y: position.y & ~15, z: position.z & ~15 }, { x, y, z })
        }
      })
    }
  })
}
