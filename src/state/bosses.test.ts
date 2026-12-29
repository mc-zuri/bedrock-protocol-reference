import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PacketsIn } from '../protocol/packets.ts'
import { barOf, type BossBar } from './bosses.ts'

const says = (packet: object, bar?: BossBar) => barOf(packet as PacketsIn['boss_event'], bar)

test('a bar with numbers or names, and what changes of it', () => {
  const bar = { title: 'Dragon', progress: 0.5, color: 'purple', overlay: 'notched_6' }
  assert.deepEqual([says({ type: 'show_bar', title: 'Dragon', bar_progress: 0.5, color: 5, overlay: 1 }), says({ type: 'show_bar', ...bar })], [bar, bar])
  assert.deepEqual(says({ type: 'show_bar' }), { title: '', progress: 1, color: 'pink', overlay: 'progress' })
  assert.deepEqual(says({ type: 'show_bar', color: 99, overlay: 99 }, bar), bar)
  const all = { title: 'Wither', progress: 0, color: 'red', overlay: 'progress' }
  assert.deepEqual(['set_bar_title', 'set_bar_progress', 'texture', 'update_properties', 'query'].map(type => says({ type, ...all }, bar)),
    [{ ...bar, title: 'Wither' }, { ...bar, progress: 0 }, { ...bar, color: 'red', overlay: 'progress' }, { ...bar, color: 'red', overlay: 'progress' }, bar])
})
