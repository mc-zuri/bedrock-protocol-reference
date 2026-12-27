import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CommandError } from './commands.ts'
import { joined } from '../../test/support/fake.ts'

test('commands.run and commands.must correlate command_output by origin uuid', async () => {
  const { connection, client } = joined()
  const running = client.commands.must('give @s stick')
  const sent = connection.sent.at(-1)
  assert.ok(sent?.name === 'command_request')
  const uuid = sent.params.origin.uuid
  connection.receive('command_output', { origin: { type: 'player', uuid, request_id: '' }, output_type: 'all', success_count: 1, output: [{ success: true, message_id: 'commands.give.success', parameters: ['Stick', '1'] }] })
  const result = await running
  assert.deepEqual([result.ok, result.successCount, result.messages], [true, 1, ['commands.give.success [Stick, 1]']])

  const failing = client.commands.must('badcmd')
  const sentFail = connection.sent.at(-1)
  assert.ok(sentFail?.name === 'command_request')
  connection.receive('command_output', { origin: { type: 'player', uuid: sentFail.params.origin.uuid, request_id: '' }, output_type: 'all', success_count: 0, output: [{ success: false, message_id: 'commands.generic.unknown', parameters: [] }] })
  await assert.rejects(failing, (error: unknown) => error instanceof CommandError && error.command === 'badcmd' && /commands\.generic\.unknown/.test(error.message))

  const emptyFail = client.commands.must('empty')
  const sentEmpty = connection.sent.at(-1)
  assert.ok(sentEmpty?.name === 'command_request')
  connection.receive('command_output', { origin: { type: 'player', uuid: sentEmpty.params.origin.uuid, request_id: '' }, output_type: 'all', success_count: 0, output: [] })
  await assert.rejects(emptyFail, /\/empty failed$/)
})
