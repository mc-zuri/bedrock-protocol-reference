import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PacketsIn } from '../../protocol/packets.ts'
import { createGlobals } from '../state.ts'
import { columnAt, createWorld, makeChanges, runtimeIdAt } from '../world.ts'
import { after, id, world } from '../../../test/support/world.ts'

const at = { x: 1, y: -2, z: 3 }

test('a block, in one of two layers', () => {
  const state = after('update_block', { position: at, block_runtime_id: id('stone'), layer: 0 })
  after('update_block', { position: at, block_runtime_id: id('water'), layer: 1 }, state)
  assert.deepEqual([runtimeIdAt(state, at), runtimeIdAt(state, at, 1)], [id('stone'), id('water')])
})

test('the fields of 1.16.201', () => {
  assert.equal(runtimeIdAt(after('update_block', { coordinates: at, block_runtime_id: id('water'), storage: 1 }), at, 1), id('water'))
})

test('nothing without a position', () => { assert.equal(runtimeIdAt(after('update_block', { block_runtime_id: 1 }), at), undefined) })

test('nothing in a section that the client has asked for and does not have yet', () => {
  const known = world(), place = (y: number) => { const position = { x: 1, y, z: 3 }; after('update_block', { position, block_runtime_id: id('stone'), layer: 0 }, known); return runtimeIdAt(known, position) }
  known.air.set('0 0', new Set([1]))
  assert.deepEqual([place(2), place(18)], [undefined, id('stone')])
  // it has come, but for its blob
  known.waiting.push({ kind: 'section', x: 0, y: 0, z: 0, hashes: ['1'], payload: Buffer.alloc(0) })
  assert.equal(place(2), id('stone'))
})

test('a block of a column that waits for its blob stays changed when that comes', () => {
  const known = createWorld(createGlobals('1.17.10').registry), position = { x: 1, y: 2, z: 3 }, [stone, dirt] = ['stone', 'dirt'].map(name => known.registry.blocksByName[name]!.defaultState) as [number, number]
  const change = (runtimeId: number) => after('update_block', { position, block_runtime_id: runtimeId, layer: 0 }, known)
  known.waiting.push({ kind: 'column', packet: { x: 0, z: 0, sub_chunk_count: 1, payload: Buffer.alloc(0) } as unknown as PacketsIn['level_chunk'], hashes: ['1', '2'] })
  change(stone)
  assert.deepEqual([runtimeIdAt(known, position), known.columns.size], [stone, 0])
  after('client_cache_miss_response', { blobs: [{ hash: 1n, payload: Buffer.alloc(0) }] }, known)
  assert.equal(runtimeIdAt(known, position), stone)
  known.waiting = []
  columnAt(known, 0, 0)
  makeChanges(known)
  assert.deepEqual([known.changed.size, runtimeIdAt(known, position)], [0, stone])
  change(dirt)
  assert.equal(runtimeIdAt(known, position), dirt)
})
