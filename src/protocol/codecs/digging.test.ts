import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Digging } from '../../state/player.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { POSITION } from '../../../test/support/receive.ts'
import { blockActions, breaksNow, destroysBlock, digActions } from './digging.ts'

const state = (stage?: Digging['stage'], version = '1.16.201') => stateOf({ player: { entityId: 5n, digging: stage && { position: POSITION, face: 1, stage } } }, version)

test('as packets of their own in 1.16.201, with its name for the cracks', () => {
  assert.deepEqual(digActions(state('start')), ['start_break', 'continue_break'].map(action => ({ runtime_entity_id: 5, action, position: POSITION, face: 1 })))
  assert.deepEqual([blockActions(state()), breaksNow(state()), breaksNow(state('go on')), breaksNow(state('at once'))], [[], false, false, true])
})

test('at once in 1.16.201: no cracks, and creative has a packet of its own for the start', () => {
  const said = (gameMode: 'survival' | 'creative') => { const known = state('at once'); known.player.gameMode = gameMode; return [destroysBlock(known), ...digActions(known)].map(a => a && `${a.action} ${a.face}`) }
  const letGo = (gameMode: 'survival' | 'creative') => { const known = state('let go'); known.player.gameMode = gameMode; return digActions(known).length }
  assert.deepEqual([letGo('survival'), letGo('creative')], [1, 0])
  // where the server breaks blocks, also creative lets go, from 1.21.60
  const serverSide = (version: string) => {
    const known = state('let go', version)
    known.player.gameMode = 'creative'
    known.globals.serverBreaks = true
    return blockActions(known).length
  }
  assert.deepEqual([serverSide('1.21.50'), serverSide('1.21.60')], [0, 1])
  assert.deepEqual([said('survival'), said('creative'), destroysBlock(state('start'))], [[undefined, 'start_break 1', 'stop_break 0'], ['creative_player_destroy_block 1', 'stop_break 0'], undefined])
})
