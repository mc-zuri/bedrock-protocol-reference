import assert from 'node:assert/strict'
import { test } from 'node:test'
import { POSITION, after } from '../../../test/support/receive.ts'

test('who is dead makes no sound of its own when the server has let it disappear', () => {
  const vanishes = (sound_id: string, position = POSITION, dies: bigint | undefined = 30n) =>
    after('level_sound_event', { sound_id, position, extra_data: -1, entity_type: 'minecraft:player', is_baby_mob: false, is_global: false }, { player: { position: POSITION, vanishes: dies } }).player.vanishes
  assert.deepEqual([vanishes('Disappeared'), vanishes('Reappeared'), vanishes('Disappeared', { x: 50, y: 2, z: 3 }), vanishes('Disappeared', POSITION, undefined)], [undefined, 30n, 30n, undefined])
})
