import assert from 'node:assert/strict'
import { test } from 'node:test'
import { versionInfo } from '../version-info.ts'
import { FormCancelReason, modalFormResponse } from './modal_form_response.ts'

test('formats modal_form_response for both answers and cancellations across versions', () => {
  const legacy = { version: versionInfo('1.19.1') }, modern = { version: versionInfo('1.26.70') }
  assert.deepEqual(modalFormResponse(legacy, { formId: 3, data: '0\n' }), { form_id: 3, data: '0\n' })
  assert.deepEqual(modalFormResponse(legacy, { formId: 3 }), { form_id: 3, data: 'null\n' })
  assert.deepEqual(modalFormResponse(modern, { formId: 3, data: 'true\n' }), { form_id: 3, has_response_data: true, data: 'true\n', has_cancel_reason: false })
  assert.deepEqual(modalFormResponse(modern, { formId: 3, cancelReason: FormCancelReason.Busy }), { form_id: 3, has_response_data: false, has_cancel_reason: true, cancel_reason: 'busy' })
})
