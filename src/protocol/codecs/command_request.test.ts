import assert from 'node:assert/strict'
import { test } from 'node:test'
import { versionInfo } from '../version-info.ts'
import { commandRequest } from './command_request.ts'

test('formats command_request version field per schema and normalizes leading slash', () => {
  const make = (version: string, command: string) => commandRequest({ globals: { version: versionInfo(version) } }, { command, uuid: '00000000-0000-4000-8000-000000000001' })
  assert.deepEqual([make('1.18.30', 'say hi').command, make('1.18.30', '/say hi').version], ['/say hi', undefined])
  assert.equal(make('1.21.42', 'tp @s 0 100 0').version, 26)
  assert.equal(make('1.26.60', 'give @s stick').version, 'latest')
  assert.equal(make('1.26.70', 'give @s stick').version, 'sameactorblockreplacementretainsitemsfix')
})
