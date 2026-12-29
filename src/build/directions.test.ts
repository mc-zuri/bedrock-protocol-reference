import assert from 'node:assert/strict'
import { test } from 'node:test'
import { faceOf, isSide, like, opposite, quarter, SIDES, sideOfQuarter, sideOfStair, stair, turned, word } from './directions.ts'

test('sides turn with the clock, and back', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(quarters => word(turned(2, quarters))), ['north', 'east', 'south', 'west', 'north'])
  for (const side of SIDES) assert.deepEqual([turned(turned(side, 1), -1), opposite(opposite(side))], [side, side])
  assert.deepEqual([isSide(1), isSide(2)], [false, true])
})

test('each kind of number gives its side again', () => {
  for (const side of SIDES) assert.deepEqual([sideOfQuarter(quarter(side)), sideOfStair(stair(side))], [side, side])
  assert.deepEqual([faceOf('west'), faceOf(4), like('north', 5), like(2, 5)], [4, 4, 'east', 5])
})
