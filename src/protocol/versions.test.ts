import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { isBedrockVersion, VERSIONS } from './versions.ts'

test('every version of minecraft-data from 1.16.201 on that has network packets of its own', () => {
  const file = new URL('../../deps/minecraft-data/data/dataPaths.json', import.meta.url)
  const { bedrock } = JSON.parse(readFileSync(file, 'utf8')) as { bedrock: Record<string, { protocol?: string }> }
  const own = Object.entries(bedrock).flatMap(([version, { protocol }]) => protocol === `bedrock/${version}` ? [version] : [])
  assert.deepEqual(VERSIONS, own.slice(own.indexOf('1.16.201')))
  assert.deepEqual([isBedrockVersion('1.26.70'), isBedrockVersion('9.9.9')], [true, false])
})
