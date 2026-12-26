import assert from 'node:assert/strict'
import { test } from 'node:test'
import { interactBlock } from './player_action.ts'
import { createState } from '../state.ts'
import { contextOf } from '../../test/fake.ts'
import { POSITION } from '../../test/receive.ts'

test('goes with a click before 1.19 only', () => {
  const at = (version: string) => interactBlock(createState({ entityId: 5n }), contextOf(version), { position: POSITION, face: 1 })
  assert.deepEqual([at('1.18.30'), at('1.16.201')?.runtime_entity_id, at('1.21.42')], [{ runtime_entity_id: 5n, action: 'interact_block', position: POSITION, face: 1 }, 5, undefined])
})
