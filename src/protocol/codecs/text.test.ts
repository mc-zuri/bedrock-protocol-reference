import assert from 'node:assert/strict'
import { test } from 'node:test'
import { versionInfo } from '../version-info.ts'
import { chatMessage } from './text.ts'

test('formats serverbound chat text packet with category on 1.21.130+', () => {
  const older = chatMessage({ version: versionInfo('1.21.42') }, { message: 'hello', sourceName: 'Tester' })
  const newer = chatMessage({ version: versionInfo('1.26.70') }, { message: 'hello', sourceName: 'Tester', xuid: '123' })
  assert.deepEqual([older.type, older.source_name, older.message, older.category], ['chat', 'Tester', 'hello', undefined])
  assert.deepEqual([newer.category, newer.xuid], ['authored', '123'])
})
