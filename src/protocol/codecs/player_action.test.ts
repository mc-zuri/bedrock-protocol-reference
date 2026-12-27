import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BlockFace } from '../enums.ts'
import { interactBlock, moveActions, startItemUseOn, startSpin, stopItemUseOn } from './player_action.ts'
import { stateOf } from '../../../test/support/fake.ts'
import { POSITION } from '../../../test/support/receive.ts'

test('goes with a click before 1.19 only', () => {
  const at = (version: string) => interactBlock(stateOf({ player: { entityId: 5n } }, version), { position: POSITION, face: BlockFace.Up })
  assert.deepEqual([at('1.18.30'), at('1.16.201')?.runtime_entity_id, at('1.21.42')], [{ runtime_entity_id: 5n, action: 'interact_block', position: POSITION, face: 1 }, 5, undefined])
})

test('start_item_use_on and stop_item_use_on are sent from 1.19.1 on', () => {
  const front = { x: POSITION.x, y: POSITION.y + 1, z: POSITION.z }
  assert.deepEqual([startItemUseOn(stateOf({}, '1.18.30'), { position: POSITION, result: front, face: BlockFace.Up }), stopItemUseOn(stateOf({}, '1.18.30'), { position: front })], [undefined, undefined])
  const start = startItemUseOn(stateOf({ player: { entityId: 5n } }, '1.21.42'), { position: POSITION, result: front, face: BlockFace.Up })
  const stop = stopItemUseOn(stateOf({ player: { entityId: 5n } }, '1.21.42'), { position: front })
  assert.deepEqual([start?.action, start?.result_position, stop?.action, stop?.face], ['start_item_use_on', front, 'stop_item_use_on', 0])
})

test('what the player begins and ends is an action where the input has no flag for it', () => {
  const said = (version: string) => moveActions(stateOf({ player: { entityId: 5n } }, version), ['sprinting', 'start_jumping', 'start_sprinting', 'stop_sneaking', 'stop_spin_attack']).map(({ action }) => action)
  assert.deepEqual([said('1.16.201'), said('1.16.210'), said('1.21.50')], [['start_sprint', 'stop_sneak', 'jump', 'stop_spin_attack'], ['stop_spin_attack'], []])
})

test('until 1.21.50 a spin starts with an action', () => {
  const spin = (version: string) => startSpin(stateOf({ player: { entityId: 5n } }, version))?.action
  assert.deepEqual([spin('1.16.201'), spin('1.20.80'), spin('1.21.50')], ['start_spin_attack', 'start_spin_attack', undefined])
})
