import assert from 'node:assert/strict'
import { test } from 'node:test'
import { structureBlock } from './structure_block_update.ts'
import { int, root, string } from '../nbt.ts'

const AT = { x: 1, y: 2, z: 3 }

test('a structure block that nobody has set up: empty until 1.26.60, and then as a new one', () => {
  const of = (protocol: number) => { const { show_bounding_box: box, structure_block_type: type, filtered_structure_name: filtered, settings: { size, integrity, pivot } } = structureBlock(AT, undefined, 1n, protocol); return [box, type, filtered, size.x, integrity, pivot.x] }
  assert.deepEqual([of(1001), of(2225), of(2259)], [[false, 0, '', 0, 0, -0.5], [false, 0, undefined, 0, 0, -0.5], [true, 1, undefined, 5, 100, 2]])
})

test('and one that somebody has', () => {
  const block = structureBlock(AT, root({ structureName: string('house'), rotation: int(1), mirror: int(2), xStructureSize: int(3), includePlayers: int(1) }), 7n, 2259)
  assert.deepEqual([block.structure_name, block.include_players, block.settings.rotation, block.settings.mirror, block.settings.size, block.settings.last_editing_player_unique_id], ['house', true, '90_deg', 'z_axis', { x: 3, y: 5, z: 5 }, 7n])
})
