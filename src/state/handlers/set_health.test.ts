import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('is the same as the attribute', () => { assert.equal(after('set_health', { health: 7 }).player.attributes.get('minecraft:health'), 7) })
