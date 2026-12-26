import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after, POSITION } from '../../test/receive.ts'

test('a teleport of this player only', () => {
  const move = (runtime_id: number) => { const { position, teleported } = after('move_player', { runtime_id, position: POSITION }, { entityId: 1n }); return [position.y, teleported] }
  assert.deepEqual([move(1), move(2)], [[2, true], [0, false]])
})
