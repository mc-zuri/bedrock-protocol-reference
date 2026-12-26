import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blockKey, createState } from './state.ts'

test('every state has its own maps, and takes what is known', () => {
  const [a, b] = [createState(), createState({ selected: 3 })]
  a.blocks.set(blockKey({ x: 1, y: -2, z: 3 }), 5)
  assert.deepEqual([[...a.blocks], b.blocks.size, a.selected, b.selected], [[['1 -2 3', 5]], 0, 0, 3])
})
