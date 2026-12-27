import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hasItemTag } from './item-tags.ts'

test('matches vanilla item tags and server-sent custom item_component tags', () => {
  assert.equal(hasItemTag('oak_planks', 'minecraft:planks'), true)
  assert.equal(hasItemTag('minecraft:charcoal', 'coals'), true)
  assert.equal(hasItemTag('crimson_log', 'logs_that_burn'), false)
  assert.equal(hasItemTag('oak_log', 'logs_that_burn'), true)
  assert.equal(hasItemTag('diamond', 'nonexistent_tag'), false)
  const custom = new Map([['mypack:crystal', new Set(['mypack:gems'])]])
  assert.equal(hasItemTag('mypack:crystal', 'mypack:gems', custom), true)
  assert.equal(hasItemTag('mypack:crystal', 'planks', custom), false)
})
