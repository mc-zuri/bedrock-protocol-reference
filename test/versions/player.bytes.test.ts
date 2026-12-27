// Real vanilla client wire bytes from bedrock-observer recordings: validates minecraft-data schemas across all 54 versions.
import assert from 'node:assert/strict'
import { suite, test } from 'node:test'
import { findField, schemaOf } from '../../src/protocol/schema.ts'
import { Wire } from '../../src/protocol/wire.ts'
import { versions } from '../support/versions.ts'

const hex = (text: string) => Buffer.from(text.replaceAll(' ', ''), 'hex')

for (const version of versions) {
  const { protocol } = schemaOf(version)
  suite(version, () => {
    const wire = new Wire(version)
    const both = (bytes: Buffer, name: string, params: object) => {
      const packet = wire.read(bytes)
      assert.equal(packet.name, name)
      assert.partialDeepStrictEqual(packet.params, params)
      assert.deepEqual(wire.write(packet), bytes)
    }

    // 1.16.201..1.21.111: action_id is zigzag32 (128 = row_right, 129 = row_left) followed by runtime_entity_id and boat_rowing_time (lf32).
    // Verified against bedrock-observer 1.17.40.6/interactions/ia_boat.proxy.bin (hex: 2c 80 02 01 00 00 00 00).
    if (protocol <= 844) {
      test('animate: row_right and row_left are 128/129 with boat_rowing_time', () => {
        both(hex('2c 8002 01 00000000'), 'animate', { action_id: 'row_right', runtime_entity_id: 1n, boat_rowing_time: 0 })
        both(hex('2c 8202 01 0000803f'), 'animate', { action_id: 'row_left', runtime_entity_id: 1n, boat_rowing_time: 1 })
      })
    } else if (protocol <= 860) {
      // 1.21.120..1.21.124: added `data: lf32` and renamed `boat_rowing_time` -> `rowing_time`
      test('animate: row_right and row_left with data and rowing_time', () => {
        both(hex('2c 8002 01 00000000 00000000'), 'animate', { action_id: 'row_right', runtime_entity_id: 1n, data: 0, rowing_time: 0 })
        both(hex('2c 8202 01 00000000 0000803f'), 'animate', { action_id: 'row_left', runtime_entity_id: 1n, data: 0, rowing_time: 1 })
      })
    }

    // Verified against bedrock-observer 1.16.201.2 prismarine_physics: input_mode 1 is mouse on every version (0 is unknown).
    test('player_auth_input: input_mode 1 is mouse', () => {
      const types = schemaOf(version).types
      const fields = (types['packet_player_auth_input'] as [string, Array<{ name: string, type: [string, { mappings: Record<string, string> }] }>])[1]
      const mappings = fields.find(f => f.name === 'input_mode')?.type[1].mappings
      assert.equal(mappings?.['0'], 'unknown')
      assert.equal(mappings?.['1'], 'mouse')
      assert.equal(mappings?.['2'], 'touch')
    })

    // Verified against bedrock-observer 1.16.201.2 pb_swim_sprint_forward: key 0 in set_entity_data is flags (MetadataFlags1), not raw index.
    test('set_entity_data: key 0 decodes as flags bitflags (swimming/sprinting)', () => {
      // id=39 (0x27), runtime_entity_id=1 (0x01), metadata count=1 (0x01), key=0 (flags), type=7 (long), [legacy_type=7 on 1.26.40+], zigzag64(8 = sprinting -> 16 = 0x10)
      // 1.19.40+ also appends EntityProperties (00 00) before tick (00)
      const types = schemaOf(version).types
      const legacy = findField(types['MetadataDictionary'], 'legacy_type') !== undefined ? '07 ' : ''
      const tail = findField(types['packet_set_entity_data'], 'properties') !== undefined ? '00 00 00' : '00'
      both(hex(`27 01 01 00 07 ${legacy}10 ${tail}`), 'set_entity_data', {
        metadata: [{ key: 'flags', type: 'long', value: { sprinting: true, swimming: false } }]
      })
    })
  })
}
