import assert from 'node:assert/strict'
import { test } from 'node:test'
import { predictionSync } from './client_movement_prediction_sync.ts'
import { versionInfo } from '../version-info.ts'

const of = (metadata: Array<[string, unknown]>, attributes: Array<[string, number]>, moves: boolean, uniqueId = -3n) =>
  predictionSync({ player: { uniqueId, metadata: new Map(metadata), attributes: new Map(attributes), abilities: { flying: true } }, globals: { version: versionInfo('1.26.70') } }, moves) as unknown as Record<string, unknown>

test('what the server has said last, and whether a key is held', () => {
  const { data_flags: flags, bounding_box: box, movement_speed: speed, health, entity_runtime_id: id, is_flying: flying } = of([['flags', { _value: 5n }], ['flags_extended', { _value: 1n }], ['boundingbox_height', 1.5]], [['minecraft:movement', 0.13]], true)
  assert.deepEqual([flags, box, speed, health, id, flying], [1n << 64n | 1n << 34n | 5n, { scale: 1, width: 0.6, height: 1.5 }, 0.13, 20, 5n, true])
})

test('nothing has been said, and no key is held', () => {
  const { data_flags: flags, entity_runtime_id: id } = of([], [], false, 4n)
  assert.deepEqual([flags, id, of([['flags', { _value: 1n << 34n }]], [], false)['data_flags']], [0n, 8n, 0n])
})
