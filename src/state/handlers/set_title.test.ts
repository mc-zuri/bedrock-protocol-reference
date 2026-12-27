import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'
import { applyPacket } from './index.ts'

test('tracks title, subtitle, action bar, durations, clear, and reset', () => {
  const base = { text: '', fade_in_time: 0, stay_time: 0, fade_out_time: 0 }
  const state = after('set_title', { ...base, type: 'set_title', text: 'Hello' })
  const snapshot = () => ({ ...state.chat.title })
  applyPacket(state, { name: 'set_title', params: { ...base, type: 'set_subtitle', text: 'World' } })
  applyPacket(state, { name: 'set_title', params: { ...base, type: 'action_bar_message', text: 'HP: 20' } })
  applyPacket(state, { name: 'set_title', params: { ...base, type: 'set_durations', fade_in_time: 5, stay_time: 40, fade_out_time: 10 } })
  assert.deepEqual(snapshot(), { title: 'Hello', subtitle: 'World', actionBar: 'HP: 20', fadeIn: 5, stay: 40, fadeOut: 10 })

  applyPacket(state, { name: 'set_title', params: { ...base, type: 'clear' } })
  assert.deepEqual(snapshot(), { title: undefined, subtitle: undefined, actionBar: undefined, fadeIn: 5, stay: 40, fadeOut: 10 })

  applyPacket(state, { name: 'set_title', params: { ...base, type: 'reset' } })
  assert.deepEqual(snapshot(), { title: undefined, subtitle: undefined, actionBar: undefined, fadeIn: 0, stay: 0, fadeOut: 0 })

  applyPacket(state, { name: 'set_title', params: { ...base, type: 99 } })
  assert.equal(snapshot().title, undefined)
})
