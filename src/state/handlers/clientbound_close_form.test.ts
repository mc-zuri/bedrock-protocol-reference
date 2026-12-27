import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'
import { applyPacket } from './index.ts'

test('clears current form on clientbound_close_form', () => {
  const state = after('modal_form_request', { form_id: 1, data: JSON.stringify({ type: 'form', title: 'X', content: '', buttons: [] }) })
  assert.equal(state.forms.current?.id, 1)
  applyPacket(state, { name: 'clientbound_close_form', params: {} })
  assert.equal(state.forms.current, undefined)
})
