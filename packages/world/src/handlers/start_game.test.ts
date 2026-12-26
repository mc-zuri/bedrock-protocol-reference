import assert from 'node:assert/strict'
import { test } from 'node:test'
import { packet } from '@bedrock-reference/testing'
import { createContext, createState } from '../state.ts'
import { startGame } from './start_game.ts'

test('the runtime ids of blocks are numbers or hashes', () => {
  const context = createContext('1.21.0'), state = createState('1.21.0')
  void startGame(packet('start_game', { dimension: 'nether', block_network_ids_are_hashes: false }), state, context)
  assert.equal(state.dimension, 1)
  const number = context.registry.blocksByName['stone']?.defaultState
  void startGame(packet('start_game', { dimension: 2, block_network_ids_are_hashes: true }), state, context)
  assert.equal(state.dimension, 2)
  assert.notEqual(context.registry.blocksByName['stone']?.defaultState, number)
  void startGame(packet('start_game', { dimension: 'other' }), state, context)
  assert.equal(state.dimension, 0)
})
