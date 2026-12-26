import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadingScreens } from './serverbound_loading_screen.ts'
import { contextOf } from '../../test/fake.ts'

test('starts and ends from 1.21.20', () => {
  assert.deepEqual([loadingScreens(contextOf('1.21.20')), loadingScreens(contextOf('1.20.80'))], [[{ type: 1 }, { type: 2 }], []])
})
