import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as pub from './index.ts'
import * as proto from './protocol/index.ts'
import * as state from './state/index.ts'

test('public, protocol, and state entrypoints expose their layered APIs', () => {
  assert.equal(typeof pub.Client, 'function')
  assert.equal(pub.BlockFace.Up, 1)
  assert.equal(pub.ItemStackResult.Success, 0)
  assert.equal('Wire' in pub, false)
  assert.equal(typeof proto.Wire, 'function')
  assert.equal(typeof proto.codecs.playerAuthInput, 'function')
  assert.equal(typeof state.createState, 'function')
  assert.equal(typeof state.applyPacket, 'function')
})
