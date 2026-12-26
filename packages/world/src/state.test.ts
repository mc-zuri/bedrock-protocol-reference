import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blockName, columnAt, createContext, createState, hashOf, runtimeIdAt, setBlock } from './state.ts'

const context = createContext('1.21.0')
context.registry.handleStartGame({})
const id = (name: string) => context.registry.blocksByName[name]?.defaultState ?? 0

test('a block has a name and its states', () => {
  assert.equal(blockName(context, id('stone')), 'stone')
  assert.equal(blockName(context, id('oak_log')), 'oak_log[pillar_axis=y]')
  assert.throws(() => blockName(context, 1e9), /No block has the runtime id 1000000000/)
})

test('a column is made once', () => {
  const state = createState('1.21.0')
  assert.equal(columnAt(state, context, 1, -2), columnAt(state, context, 1, -2))
})

test('a block is changed in its column and layer, also under 0', () => {
  const state = createState('1.21.0'), at = { x: 17, y: -3, z: -20 }
  setBlock(state, at, id('stone'))
  assert.equal(runtimeIdAt(state, context, at), undefined, 'no column')
  columnAt(state, context, 1, -2)
  assert.equal(runtimeIdAt(state, context, at), undefined, 'no section')
  setBlock(state, at, id('stone'))
  setBlock(state, at, id('water'), 1)
  assert.deepEqual([runtimeIdAt(state, context, at), runtimeIdAt(state, context, at, 1)], [id('stone'), id('water')])
})

test('a section of only air', () => {
  const state = createState('1.21.0')
  state.air.set('0 0', new Set([1]))
  assert.equal(runtimeIdAt(state, context, { x: 0, y: 20, z: 0 }), id('air'))
  assert.equal(runtimeIdAt(state, context, { x: 0, y: 40, z: 0 }), undefined)
})

test('a hash is a bigint, or two halves as protodef has it', () => {
  assert.equal(hashOf(5n), 5n)
  assert.equal(hashOf(Object.assign([1, 2], { valueOf: () => 2n ** 32n + 2n })), 2n ** 32n + 2n)
  assert.equal(hashOf(-1n), 2n ** 64n - 1n)
})
