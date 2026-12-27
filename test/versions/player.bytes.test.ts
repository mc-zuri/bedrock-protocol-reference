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

    // Verified against bedrock-observer 1.26.20.4/1.26.60.5/1.26.70.3 protocol_titles:
    // camera_instruction.fade wraps time and color in optional flags (1.20.30+), and fov.ease_type is string (1.26.10+).
    const camDef = schemaOf(version).types['packet_camera_instruction']
    if (findField(camDef, 'fade') !== undefined) {
      const fields = (camDef as [string, Array<{ name: string }>])[1]
      const afterFade = fields.length - 3 // trailing optional fields after fade (target, remove_target, fov, spline, attach, detach)
      const trailingZeros = '00'.repeat(afterFade)
      test('camera_instruction: fade time and color are optional', () => {
        both(hex(`ac02 00 00 01 01 cdcc4c3e cdcc4c3e cdcc4c3e 01 0000803f 00000000 00000000 ${trailingZeros}`), 'camera_instruction', {
          fade: { time: { fade_in_duration: Math.fround(0.2), wait_duration: Math.fround(0.2), fade_out_duration: Math.fround(0.2) }, color: { x: 1, y: 0, z: 0 } }
        })
        both(hex(`ac02 00 00 01 01 cdcc4c3e cdcc4c3e cdcc4c3e 00 ${trailingZeros}`), 'camera_instruction', {
          fade: { time: { fade_in_duration: Math.fround(0.2), wait_duration: Math.fround(0.2), fade_out_duration: Math.fround(0.2) } }
        })
      })
      if (protocol >= 944) {
        test('camera_instruction: fov ease_type is a string from 1.26.10', () => {
          both(hex('ac02 00 00 00 00 00 01 00004842 9a99993e 06 6c696e656172 00 00 00 00'), 'camera_instruction', {
            fov: { field_of_view: 50, ease_time: Math.fround(0.3), ease_type: 'linear', clear: false }
          })
        })
      }
    }

    // Verified against bedrock-observer 1.26.60.5/1.26.70.3 physics_features and Mojang MovementEffectPacketPayload.json:
    // both effect_type (MovementEffectType) and effect_duration are signed zigzag32 (not unsigned varint).
    const moveEffectDef = schemaOf(version).types['packet_movement_effect']
    if (moveEffectDef !== undefined) {
      test('movement_effect: effect_type and effect_duration are zigzag32', () => {
        both(hex('be02 01 00 32 8c1a'), 'movement_effect', { runtime_id: 1n, effect_type: 'GLIDE_BOOST', effect_duration: 25, tick: 3340n })
        both(hex('be02 01 01 01 00'), 'movement_effect', { runtime_id: 1n, effect_type: 'invalid', effect_duration: -1, tick: 0n })
        const effectType = schemaOf(version).types['MovementEffectType'] as [string, { mappings: Record<string, string> }]
        if (effectType[1].mappings['1'] === 'GEYSER_BOOST') {
          both(hex('be02 01 02 78 ba1f'), 'movement_effect', { runtime_id: 1n, effect_type: 'GEYSER_BOOST', effect_duration: 60, tick: 4026n })
        }
      })
    }
  })
}
