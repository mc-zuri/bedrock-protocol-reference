import assert from 'node:assert/strict'
import { test } from 'node:test'
import { enumOf, findField, schemaOf, uses } from './schema.ts'

test('the schema of a version', () => {
  assert.equal(schemaOf('1.21.42').protocol, 748)
  assert.throws(() => schemaOf('1.0.0'), /no Bedrock 1\.0\.0/)
})

test('enumOf: the names of a mapper', () => {
  assert.deepEqual(enumOf(['mapper', { type: 'u8', mappings: { 0: 'take', 1: 'place' } }]), { 0: 'take', 1: 'place' })
  for (const type of ['u8', undefined, ['array', 'u8'], ['array', { type: 'u8' }]]) assert.throws(() => enumOf(type), /Not a mapper/)
})

test('findField: the first field with the name, at any depth', () => {
  const type = ['container', [{ name: 'a', type: 'u8' }, { name: 'b', type: ['container', [{ name: 'c', type: 'li32' }]] }]]
  assert.deepEqual([findField(type, 'a'), findField(type, 'c'), findField(type, 'd'), findField(undefined, 'a')], ['u8', 'li32', undefined, undefined])
})

test('uses: a type in another one, by its whole name', () => {
  const type = ['container', [{ name: 'a', type: ['option', 'RecipeIngredient2'] }]]
  assert.deepEqual(['RecipeIngredient2', 'option', 'RecipeIngredient'].map(name => uses(type, name)), [true, true, false])
  assert.equal(uses(undefined, 'option'), false)
})
