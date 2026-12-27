import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('records chat, translation, and raw text messages', () => {
  const chat = after('text', { type: 'chat', needs_translation: false, source_name: 'Steve', message: 'hi', xuid: '', platform_chat_id: '' }).chat
  assert.deepEqual(chat.messages, [{ type: 'chat', source: 'Steve', message: 'hi', needsTranslation: false }])
  const translated = after('text', { type: 'translation', needs_translation: true, parameters: ['Steve'], xuid: '', platform_chat_id: '' }).chat
  assert.deepEqual(translated.messages, [{ type: 'translation', message: '', parameters: ['Steve'], needsTranslation: true }])
})
