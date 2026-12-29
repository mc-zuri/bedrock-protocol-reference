import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Bot } from './bot.ts'
import { goalAmong } from './goals.ts'

test('one of some cells is the goal, and who stands on a slab in it is there', () => {
  const bot = { blockAt: ({ x }: { x: number }) => ({ shapes: x === 5 ? [[0, 0, 0, 1, 0.5, 1]] : [] }) } as unknown as Bot
  const goal = goalAmong(bot, [{ x: 1, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }]), at = (x: number, y: number) => ({ x, y, z: 0 }) as Parameters<typeof goal.isEnd>[0]
  assert.deepEqual([at(1, 0), at(5, 0), at(5, 1), at(1, 1), at(3, 0)].map(cell => goal.isEnd(cell)), [true, true, true, false, false])
  assert.deepEqual([goal.heuristic(at(4, 0)), goal.heuristic(at(1, 2))], [1, 2])
})
