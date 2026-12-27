import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('parses and records modal_form_request as current form', () => {
  const data = JSON.stringify({ type: 'form', title: 'Shop', content: '', buttons: [{ text: 'Buy' }] })
  const { forms } = after('modal_form_request', { form_id: 4, data })
  assert.deepEqual([forms.current?.id, forms.current?.payload.type, forms.history.length], [4, 'form', 1])
})
