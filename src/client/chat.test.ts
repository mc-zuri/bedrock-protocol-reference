import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joined } from '../../test/support/fake.ts'

test('chat sends messages, exposes titles/toasts, and waits for matching messages', async () => {
  const { connection, client } = joined('1.26.70')
  client.chat.say('hello world', 'Tester')
  client.chat.say('default source')
  assert.deepEqual(connection.names(), ['text', 'text'])

  const byString = client.chat.waitFor('Quest')
  const byRegex = client.chat.waitFor(/Quest \d+/)
  const byFn = client.chat.waitFor(m => m.type === 'system')
  connection.receive('text', { type: 'system', needs_translation: false, message: 'Quest 42 started', xuid: '', platform_chat_id: '' })
  assert.deepEqual((await Promise.all([byString, byRegex, byFn])).map(m => m.message), ['Quest 42 started', 'Quest 42 started', 'Quest 42 started'])

  connection.receive('set_title', { type: 'set_title', text: 'Victory', fade_in_time: 0, stay_time: 0, fade_out_time: 0 })
  connection.receive('toast_request', { title: 'Done', message: 'Saved' })
  assert.deepEqual([client.chat.title.title, client.chat.toasts], ['Victory', [{ title: 'Done', message: 'Saved' }]])
})

test('the player speaks by the name that the server lists', () => {
  const { connection, client } = joined('1.26.70')
  const said = () => connection.sent.splice(0).flatMap(p => p.name === 'text' ? [[p.params.source_name, p.params.xuid]] : [])
  client.chat.say('hi')
  connection.receive('player_list', { records: [{ entity_unique_id: 1n, username: 'Steve', xbox_user_id: '42' }] })
  client.chat.say('hi')
  client.chat.say('hi', 'Alex', '43')
  assert.deepEqual(said(), [['', ''], ['Steve', '42'], ['Alex', '43']])
})

test('a whisper is a command, and an error when there is no such player', async () => {
  const { connection, client } = joined()
  const answer = (count: number) => {
    const sent = connection.sent.at(-1)!
    assert.ok(sent.name === 'command_request')
    connection.receive('command_output', { origin: { type: 'player', uuid: sent.params.origin.uuid, request_id: '' }, output_type: 'all', success_count: count, output: [] })
    return sent.params.command
  }
  const said = client.chat.whisper('Some One', 'hello there')
  assert.equal(answer(1), '/tell "Some One" hello there')
  await said
  const lost = client.chat.whisper('Nobody', 'hello')
  answer(0)
  await assert.rejects(lost, /failed/)
})
