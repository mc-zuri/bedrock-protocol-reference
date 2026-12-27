import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Digging } from '../../state/player.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { POSITION } from '../../../test/support/receive.ts'
import { blockActions, breaksNow, destroysBlock, digActions } from './digging.ts'

const state = (stage?: Digging['stage']) => stateOf({ player: { entityId: 5n, digging: stage && { position: POSITION, face: 1, stage } } }, '1.16.201')

test('as packets of their own in 1.16.201, with its name for the cracks', () => {
  assert.deepEqual(digActions(state('start')), ['start_break', 'continue_break'].map(action => ({ runtime_entity_id: 5, action, position: POSITION, face: 1 })))
  assert.deepEqual([blockActions(state()), breaksNow(state()), breaksNow(state('go on')), breaksNow(state('at once'))], [[], false, false, true])
})

test('at once in 1.16.201: no cracks, and creative has a packet of its own for the start', () => {
  const said = (gameMode: 'survival' | 'creative') => { const known = state('at once'); known.player.gameMode = gameMode; return [destroysBlock(known), ...digActions(known)].map(a => a && `${a.action} ${a.face}`) }
  const letGo = (gameMode: 'survival' | 'creative') => { const known = state('let go'); known.player.gameMode = gameMode; return digActions(known).length }
  assert.deepEqual([letGo('survival'), letGo('creative')], [1, 0])
  // where the server breaks blocks, also creative lets go
  const serverSide = state('let go')
  Object.assign(serverSide.player, { gameMode: 'creative' })
  serverSide.globals.serverBreaks = true
  assert.equal(blockActions(serverSide).length, 1)
  assert.deepEqual([said('survival'), said('creative'), destroysBlock(state('start'))], [[undefined, 'start_break 1', 'stop_break 0'], ['creative_player_destroy_block 1', 'stop_break 0'], undefined])
})
