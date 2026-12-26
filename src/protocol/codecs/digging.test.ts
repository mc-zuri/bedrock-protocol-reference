import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Digging } from '../../state/player.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { POSITION } from '../../../test/support/receive.ts'
import { blockActions, breaksNow, digActions } from './digging.ts'

const state = (stage?: Digging['stage']) => stateOf({ player: { entityId: 5n, digging: stage && { position: POSITION, face: 1, stage } } }, '1.16.201')

test('as packets of their own in 1.16.201, with its name for the cracks', () => {
  assert.deepEqual(digActions(state('start')), ['start_break', 'continue_break'].map(action => ({ runtime_entity_id: 5, action, position: POSITION, face: 1 })))
  assert.deepEqual([blockActions(state()), breaksNow(state()), breaksNow(state('go on')), breaksNow(state('at once'))], [[], false, false, true])
})
