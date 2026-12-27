import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('keeps what the server has set, to say it again', () => {
  assert.equal(after('adventure_settings', { custom_stored_permissions: 7 }, {}, '1.18.30').player.settings?.custom_stored_permissions, 7)
})
