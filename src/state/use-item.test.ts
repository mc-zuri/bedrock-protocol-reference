import assert from 'node:assert/strict'
import { test } from 'node:test'
import { breaksWith, dropped, shot, usedInAir, usedOnBlock, wearOf, type SlotChange } from './use-item.ts'
import { InventoryState } from './inventory.ts'
import type { PlayerState } from './player.ts'
import { columnAt, setBlock } from './world.ts'
import { compounds, int, root, short } from '../protocol/nbt.ts'
import type { ItemLike } from '../protocol/items.ts'
import { stateOf } from '../../test/support/fake.ts'

const AT = { x: 0, y: 100, z: 0 }

function holding (item: ItemLike | undefined, more: Record<string, ItemLike> = {}, player: Partial<PlayerState> = {}, block = 'stone', version?: string) {
  const slots = Object.entries({ ...(item && { 'inventory 0': item }), ...more }).map(([key, one]) => [key, { metadata: 0, stackId: 1, ...one }] as [string, ItemLike & { metadata: number, stackId: number }])
  const state = stateOf({ player, inventory: new InventoryState(slots) }, version)
  columnAt(state.world, 0, 0)
  setBlock(state.world, AT, state.globals.registry.blocksByName[block]!.defaultState!)
  return state
}
const said = (changes: SlotChange[]) => changes.map(({ place, after }) => `${place.container} ${place.slot}: ${after ? `${after.count} ${after.name}` : '-'}`)

test('armor goes on when nothing is worn there', () => {
  const wears = (name: string, more?: Record<string, ItemLike>) => said(usedInAir(holding({ name, count: 1 }, more)))
  assert.deepEqual(wears('diamond_boots'), ['hotbar 0: -', 'armor 3: 1 diamond_boots'])
  assert.deepEqual(wears('elytra'), ['hotbar 0: -', 'armor 1: 1 elytra'])
  assert.deepEqual([wears('iron_helmet', { 'armor 0': { name: 'turtle_helmet', count: 1 } }), wears('stick'), said(usedInAir(holding(undefined)))], [[], [], []])
})

test('what is thrown is gone, but not in creative', () => {
  assert.deepEqual(said(usedInAir(holding({ name: 'snowball', count: 16 }))), ['hotbar 0: 15 snowball'])
  assert.deepEqual(said(usedInAir(holding({ name: 'ender_pearl', count: 1 }))), ['hotbar 0: -'])
  assert.deepEqual(usedInAir(holding({ name: 'ender_pearl', count: 1 }, {}, { gameMode: 'creative' })), [])
})

test('a click on a block: it is placed, or the block takes the item, or the click', () => {
  const clicks = (item: ItemLike | undefined, block?: string, player?: Partial<PlayerState>, version?: string) => { const { changes, places } = usedOnBlock(holding(item, {}, player, block, version), AT); return [places, ...said(changes)] }
  const stone = { name: 'stone', count: 2, blockId: 1 }, sneaking = { sneaking: true, sprinting: false, gliding: false, swimming: false, spinAttack: false, crawling: false }
  assert.deepEqual(clicks(stone), [true, 'hotbar 0: 1 stone'])
  assert.deepEqual(clicks(stone, 'stone', { gameMode: 'creative' }), [true])
  assert.deepEqual([clicks(stone, 'crafting_table'), clicks(stone, 'crafting_table', { flags: sneaking })], [[false], [true, 'hotbar 0: 1 stone']])
  const plays = (version: string) => [clicks({ name: 'music_disc_cat', count: 1 }, 'jukebox', {}, version), clicks({ name: 'writable_book', count: 1 }, 'lectern', {}, version)]
  assert.deepEqual([plays('1.26.60'), plays('1.26.45')], [[[false, 'hotbar 0: -'], [false, 'hotbar 0: -']], [[false], [false]]])
  assert.deepEqual([clicks({ name: 'water_bucket', count: 1 }), clicks({ name: 'bucket', count: 1 }, 'water')], [[true, 'hotbar 0: 1 bucket'], [true, 'hotbar 0: 1 water_bucket']])
  assert.deepEqual([clicks({ name: 'painting', count: 1 }), clicks({ name: 'stick', count: 1 }), clicks(undefined)], [[true, 'hotbar 0: -'], [false], [false]])
  assert.deepEqual(usedOnBlock(holding(stone), { x: 99, y: 0, z: 99 }).places, true) // a block that is not known
})

test('a drawn bow takes the first arrow and wears', () => {
  const bow = { name: 'bow', count: 1 }, arrows = { 'inventory 9': { name: 'arrow', count: 5 } }
  const shoots = (item: ItemLike, more: Record<string, ItemLike>, since = 0n, player: Partial<PlayerState> = {}) => shot(holding(item, more, { tick: 10n, using: { item: { ...item, metadata: 0, stackId: 1 }, since }, ...player }))
  const [arrow, worn] = shoots({ ...bow, nbt: root({ Damage: int(3) }) }, arrows)
  assert.deepEqual([said([arrow!, worn!]), worn?.after?.nbt?.value['Damage']], [['inventory 9: 4 arrow', 'hotbar 0: 1 bow'], int(4)])
  assert.deepEqual(shoots(bow, arrows)[1]?.after?.nbt?.value['Damage'], int(1))
  assert.deepEqual([shoots(bow, {}), shoots(bow, arrows, 9n), shoots(bow, arrows, 0n, { gameMode: 'creative' }), shot(holding(bow, arrows))], [[], [], [], []])
  const trident = { name: 'trident', count: 1 }
  assert.deepEqual(said(shoots(trident, {})), ['hotbar 0: -'])
  assert.deepEqual([shoots(trident, {}, 1n), shoots(trident, {}, 0n, { gameMode: 'creative' }), shoots({ ...trident, nbt: root({ ench: compounds([{ id: short(30), lvl: short(1) }]) }) }, {}), shot(holding(trident))], [[], [], [], []], 'not ready, creative, riptide')
})

test('tools wear when they break a block, swords twice as much', () => {
  assert.deepEqual(['iron_pickaxe', 'stone_axe', 'golden_shovel', 'wooden_hoe', 'shears', 'iron_sword', 'stick'].map(name => wearOf({ name, count: 1, metadata: 0, stackId: 1 })), [1, 1, 1, 1, 1, 2, 0])
  // neither a stick nor an empty hand wears
  assert.deepEqual([breaksWith(stateOf()), breaksWith(stateOf({ inventory: new InventoryState([['inventory 0', { name: 'stick', count: 1, metadata: 0, stackId: 1 }]]) }))], [[], []])
})

test('a tool without a damage is worn by 0 for servers until 1.17.0', () => {
  const before = (version: string) => breaksWith(holding({ name: 'wooden_pickaxe', count: 1 }, {}, {}, 'stone', version))[0]?.before?.nbt
  assert.deepEqual([before('1.17.0'), before('1.17.10')], [root({ Damage: int(0) }), undefined])
})

test('one of the hand is thrown away, or all of it', () => {
  const state = holding({ name: 'stick', count: 3 })
  assert.deepEqual([said(dropped(state, false)), said(dropped(state, true)), dropped(holding(undefined), true)], [['hotbar 0: 2 stick'], ['hotbar 0: -'], []])
})
