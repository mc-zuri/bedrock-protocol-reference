import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createGlobals, createState } from './state.ts'

test('every state has its own parts, and one registry for the session', () => {
  const globals = createGlobals('1.21.42'), [a, b] = [createState(globals), createState(globals)]
  a.entities.set(1n, { type: 'minecraft:pig', uniqueId: 1n, position: a.player.position })
  a.player.selected = 3
  a.requests.responses.set(-1, { id: -1, status: 0, slots: [] })
  assert.deepEqual([b.entities.size, b.player.selected, b.requests.responses.size, b.requests.last], [0, 0, 0, 1])
  assert.equal(a.world.registry, globals.registry)
  assert.equal(globals.items.registry, globals.registry)
})
