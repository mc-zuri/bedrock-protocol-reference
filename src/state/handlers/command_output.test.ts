import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('stores command_output keyed by origin uuid', () => {
  const uuid = '00000000-0000-4000-8000-000000000001'
  const state = after('command_output', { origin: { type: 'player', uuid, request_id: '' }, output_type: 'all', success_count: 1, output: [{ success: true, message_id: 'commands.give.success', parameters: ['Stick', '1'] }] })
  assert.equal(state.commands.outputs.get(uuid)?.success_count, 1)
})
