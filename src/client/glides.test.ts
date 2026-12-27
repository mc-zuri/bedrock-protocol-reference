import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Glides } from './glides.ts'
import { entityOf } from '../../test/support/fake.ts'

test('an entity is shown where it has appeared, and glides to where the server says in 3 ticks', () => {
  const glides = new Glides(), start = { x: 0, y: 0, z: 0 }, pig = entityOf('pig', 1n, { start, position: start }), entities = new Map([[1n, pig]])
  const next = () => { glides.step(entities); return glides.where(1n, pig).x }
  assert.equal(next(), 0)
  pig.position = { x: 3, y: 0, z: 0 }
  assert.deepEqual([next(), next(), next(), next()], [1, 2, 3, 3])
  pig.position = { x: 6, y: 0, z: 0 }
  assert.equal(next(), 4)
  pig.position = { x: 10, y: 0, z: 0 } // the 3 ticks begin again
  assert.equal(next(), 6)
  entities.delete(1n)
  glides.step(entities)
  assert.equal(glides.where(1n, pig).x, 10) // not shown: where the server has it
})
