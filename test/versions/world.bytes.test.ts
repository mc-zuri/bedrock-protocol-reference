// Bytes worked out by hand, from gophertunnel and the documentation of Endstone: for what no fixture has.
import assert from 'node:assert/strict'
import { suite, test } from 'node:test'
import { schemaOf } from '../../src/protocol/schema.ts'
import { Wire } from '../../src/protocol/wire.ts'
import { versions } from '../support/versions.ts'

const hex = (text: string) => Buffer.from(text.replaceAll(' ', ''), 'hex')

for (const version of versions) {
  const { protocol, types } = schemaOf(version)
  suite(version, () => {
    const wire = new Wire(version)
    /** The packet reads as this, and writes the same bytes. */
    const both = (bytes: Buffer, name: string, params: object) => {
      const packet = wire.read(bytes)
      assert.equal(packet.name, name)
      assert.partialDeepStrictEqual(packet.params, params)
      assert.deepEqual(wire.write(packet), bytes)
    }

    test('update_block_synced: the entity is unsigned, and each transition has its name', () => {
      // id; position 1 -2 3 (y is unsigned before 1.26.10), block 5, flags 3, layer 0, entity -1 in 64 bits, transition
      for (const [number, name] of ['entity', 'create', 'destroy'].entries()) {
        both(hex(`6e 02 01 06 05 03 00 ffffffffffffffffff01 0${number}`), 'update_block_synced', { block_runtime_id: 5, entity_unique_id: 2n ** 64n - 1n, transition_type: name })
      }
    })
    if (types['packet_compressed_biome_definitions'] !== undefined) {
      test('compressed_biome_definitions: any bytes', () => {
        // id 301, 4 bytes that are no text
        both(hex('ad02 04 00ff80c3'), 'compressed_biome_definitions', { raw_payload: hex('00ff80c3') })
      })
    }
    if (protocol >= 465) {
      test('update_subchunk_blocks: a section under 0', () => {
        // -64 is a signed number of 32 bits written as unsigned, and as zigzag from 1.26.10
        const y = protocol >= 944 ? '7f' : 'c0ffffff0f'
        both(hex(`ac01 20 ${y} 1f 00 00`), 'update_subchunk_blocks', { x: 16, y: -64, z: -16, blocks: [], extra: [] })
      })
    }
  })
}
