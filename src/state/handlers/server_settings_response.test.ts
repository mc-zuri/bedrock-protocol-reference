import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('keeps the page of the server for the settings, beside any form', () => {
  const { forms } = after('server_settings_response', { form_id: 4, data: JSON.stringify({ type: 'custom_form', title: { rawtext: [{ translate: 'gui.yes' }] }, content: [] }) })
  assert.deepEqual([forms.settings?.id, forms.settings?.payload.title, forms.current, forms.history.length], [4, 'Yes', undefined, 0])
})
