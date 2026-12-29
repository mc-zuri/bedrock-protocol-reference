import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Wire } from '../wire.ts'
import { npcButton, npcRequest } from './npc_request.ts'

test('what a real client has sent to an NPC: opened, the first button, closed', () => {
  const wire = new Wire('1.26.51')
  const sent = (['open', 0, 'close'] as const).map(does => wire.write({ name: 'npc_request', params: npcRequest({ entityId: 2n, scene: 'observer_npc', does }) }).toString('hex'))
  assert.deepEqual(sent, ['62020600000c6f627365727665725f6e7063', '62020100000c6f627365727665725f6e7063', '62020200000c6f627365727665725f6e7063'])
})

test('a button is its number on the wire, also one that has no name', () => {
  const wire = new Wire('1.26.51')
  assert.deepEqual([1, 6, 9].map(does => wire.write({ name: 'npc_request', params: npcRequest({ entityId: 2n, scene: '', does }) }).toString('hex')), ['620201000100', '620201000600', '620201000900'])
})

test('the number of the button is read back from the packet', () => {
  assert.deepEqual([0, 5, 9].map(does => npcButton(npcRequest({ entityId: 2n, scene: '', does }))), [0, 5, 9])
})
