import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../test/receive.ts'

test('the NBT of a block', async () => {
  const nbt = { type: 'compound', name: '', value: {} }
  assert.deepEqual([...(await after('block_entity_data', { position: { x: 1, y: 2, z: 3 }, nbt })).blockEntities], [['1 2 3', nbt]])
})
