import assert from 'node:assert/strict'
import { test } from 'node:test'
import { liquidLookedAt, lookedAt } from './crosshair.ts'
import { entityOf } from '../../test/support/fake.ts'
import { at, walking } from '../../test/support/walking.ts'

test('the crosshair meets the water that it goes through, for a bucket', () => {
  const { client, state, put, putId } = walking(), water = state.world.registry.blocksByName['water']!.defaultState!, cell = at(0, 2, 0)
  put(at(0, 2, -1), 'stone')
  put(cell, 'water')
  client.input.lookAt({ x: 0.5, y: cell.y + 0.5, z: 2.5 })
  assert.deepEqual([lookedAt(state).block?.position, liquidLookedAt(state)?.position], [at(0, 2, -1), cell])
  // flowing water does not fill it
  putId(cell, water + 1)
  assert.equal(liquidLookedAt(state), undefined)
  putId(cell, water)
  state.entities.set(5n, entityOf('cow', 9n, { position: { x: 0.5, y: cell.y + 1, z: 1.5 }, metadata: new Map([['boundingbox_width', 0.9], ['boundingbox_height', 1.3]]) }))
  assert.equal(liquidLookedAt(state), undefined)
  state.entities.clear()
  put(at(0, 1), 'stone')
  assert.equal(liquidLookedAt(state), undefined)
  client.input.look(-90, 0)
  assert.equal(liquidLookedAt(state), undefined)
})
