import assert from 'node:assert/strict'
import { test } from 'node:test'
import { playing } from '../../test/support/fake.ts'

test('the screen has to be the one that is open', () => {
  assert.throws(() => playing(undefined, []).client.screen('anvil'), /Not the screen "anvil": nothing is open/)
  assert.throws(() => playing('anvil', []).client.screen('loom'), /Not the screen "loom": anvil is open/)
  assert.throws(() => playing('anvil', []).client.screen('furnace'), /anvil is open/)
  for (const window of ['furnace', 'blast_furnace', 'smoker'] as const) assert.equal(playing(window, []).client.screen('furnace').window.type, window)
  assert.equal(playing('hopper', []).client.screen('container').window.type, 'hopper')
})
