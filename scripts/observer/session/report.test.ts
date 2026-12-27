import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CaseResult, SessionResult } from './replay.ts'
import { byMovement, byPacket, judge } from './report.ts'

const one = (name: string, result: Partial<CaseResult> = {}): CaseResult => ({ name, inputs: 5, differ: 0, near: 0, packets: [], problems: [], noWorld: false, ...result })
const session = (time: number, ...cases: CaseResult[]): SessionResult => ({ file: `${time}`, build: '1.26.60.5', scenario: 'a', time, cases, unread: {}, missingBlobs: 0 })
const input = { at: 2, tick: '7', differs: ['position', '-up'], detail: 'position: vanilla 1, ours 2' }
const statuses = (results: SessionResult[], known = {}, onlyMovement = false) => Object.fromEntries(judge(results, known, onlyMovement).map(({ name, status }) => [name, status]))

test('judge: a status for each case', () => {
  const results = [session(1, one('good'), one('moves', { input }), one('sends', { packets: ['missing text'] }), one('stops', { problems: ['a'] }), one('void', { input, noWorld: true }), one('none', { inputs: 0 }))]
  assert.deepEqual(statuses(results), { good: 'pass', moves: 'fail', sends: 'fail', stops: 'fail', void: 'no world', none: 'empty' })
  assert.deepEqual(statuses(results, {}, true), { good: 'pass', moves: 'fail', sends: 'pass', stops: 'pass', void: 'no world', none: 'empty' })
  assert.deepEqual(statuses(results, { '1.26.60.5/a/good': 'why', '1.26.60.5/a/moves': 'why' }), { good: 'fixed', moves: 'known', sends: 'fail', stops: 'fail', void: 'no world', none: 'empty' })
})

test('judge: the last recording of a case counts', () => {
  assert.deepEqual(statuses([session(2, one('again')), session(1, one('again', { input }), one('once', { input }))]), { again: 'pass', once: 'fail' })
})

test('groups: only what failed, the largest first', () => {
  const cases = judge([session(1, one('a', { input }), one('b', { input, packets: ['missing text', 'extra text'] }), one('c', { packets: ['missing text'], problems: ['x', 'x'] }), one('d', { input, noWorld: true }))], {})
  assert.deepEqual(byMovement(cases), [{ what: 'position -up', cases: 2, scenarios: ['a'], example: '1.26.60.5/a/a, input 2 (tick 7), position: vanilla 1, ours 2' }])
  assert.deepEqual(byPacket(cases).map(({ what, cases }) => [what, cases]), [['missing text', 2], ['extra text', 1], ['problem: x', 1]])
})
