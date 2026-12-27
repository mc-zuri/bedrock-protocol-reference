import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Dimension } from '../enums.ts'
import { versionInfo } from '../version-info.ts'
import { subchunkRequests } from './subchunk_request.ts'

const wanted = { x: 1, z: -2, dimension: Dimension.Overworld, sections: [-4, -3] }

test('1.18.0 asks for each section by itself', () => {
  assert.deepEqual(subchunkRequests(wanted, versionInfo('1.18.0')), [{ dimension: 0, x: 1, y: -4, z: -2 }, { dimension: 0, x: 1, y: -3, z: -2 }])
})

test('later versions ask for all of a column', () => {
  const [request, ...others] = subchunkRequests(wanted, versionInfo('1.18.11'))
  assert.equal(others.length, 0)
  assert.deepEqual(request?.origin, { x: 1, y: 0, z: -2 })
  assert.partialDeepStrictEqual(request?.requests, [{ dy: -4 }, { dy: -3 }])
})
