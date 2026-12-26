import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fromJson, toJson, toPrettyJson } from './json.ts'

test('a bigint is kept', () => {
  assert.equal(toJson({ a: -5n, b: '5' }), '{"a":"-5n","b":"5"}')
  assert.deepEqual(fromJson('{"a":"-5n","b":"5"}'), { a: -5n, b: '5' })
})

test('a text that looks like a bigint stays a text', () => {
  for (const text of ['5n', '-5n', '\\5n', '\\\\5n', 'n', '\\n']) assert.equal(fromJson(toJson(text)), text)
  assert.equal(toJson('5n'), '"\\\\5n"')
})

test('toPrettyJson: what fits is on one line', () => {
  assert.equal(toPrettyJson({ a: [1, 2], b: 'x' }, 40), '{"a":[1,2],"b":"x"}')
  assert.equal(toPrettyJson({ a: [1, 2], b: undefined, c: ['long', 'text'] }, 14), '{\n  "a": [1,2],\n  "c": [\n    "long",\n    "text"\n  ]\n}')
  assert.equal(toPrettyJson([], 1), '[]')
  assert.equal(toPrettyJson({}, 1), '{}')
  assert.equal(toPrettyJson('longer than that', 3), '"longer than that"')
})
