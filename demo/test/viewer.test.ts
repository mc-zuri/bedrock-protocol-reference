import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

const checkout = mkdtempSync(join(tmpdir(), 'viewer-')), folder = join(checkout, 'packages/prismarine-viewer/public')
after(() => { rmSync(checkout, { recursive: true }) })
mkdirSync(join(folder, 'textures'), { recursive: true })
writeFileSync(join(folder, 'textures/a.png'), '')
writeFileSync(join(folder, 'index.html'), '')
process.env['BEDROCK_VIEWER'] = checkout
const { assetFile, viewerProblem } = await import('../server/viewer.ts')

test('only the files that the viewer needs are given', () => {
  assert.equal(assetFile('/textures/a.png'), join(folder, 'textures', 'a.png'))
  for (const path of ['/textures/b.png', '/index.html', '/textures/../index.html', '/textures/../../secret', '/textures/..\\..\\secret']) assert.equal(assetFile(path), undefined)
})

test('it says what is missing', () => { assert.match(viewerProblem() ?? '', /No worker\.js .*demo:setup/) })
