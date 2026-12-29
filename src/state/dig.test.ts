import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compounds, root, short } from '../protocol/nbt.ts'
import { stateOf } from '../../test/support/fake.ts'
import type { PlayerState } from './player.ts'
import { digSpeed, swingTicks } from './dig.ts'
import { columnAt, setBlock } from './world.ts'

const enchanted = (id: number, lvl: number) => root({ ench: compounds([{ id: short(id), lvl: short(lvl) }]) })

/** What the server says of a block: its share in a tick, of 65535. */
function said (block: string, tool?: string, { version = '1.26.51', efficiency = 0, aqua = false, water = false, player = {}, effects = {} }: { version?: string, efficiency?: number, aqua?: boolean, water?: boolean | 'in a block', player?: Partial<PlayerState>, effects?: Record<number, number> } = {}) {
  const state = stateOf({ player: { position: { x: 0.5, y: 101.62, z: 0.5 }, ...player } }, version), id = (name: string) => state.globals.registry.blocksByName[name]!.defaultState!
  if (tool) state.inventory.apply([['inventory 0', { name: tool, count: 1, metadata: 0, stackId: 1, ...(efficiency && { nbt: enchanted(15, efficiency) }) }]])
  if (aqua) state.inventory.apply([['armor 0', { name: 'iron_helmet', count: 1, metadata: 0, stackId: 2, nbt: enchanted(8, 1) }]])
  for (const [effect, level] of Object.entries(effects)) state.player.effects.set(Number(effect), { amplifier: level - 1, duration: 100 })
  if (water) { columnAt(state.world, 0, 0); setBlock(state.world, { x: 0, y: 101, z: 0 }, id('water'), water === true ? 0 : 1) }
  const speed = digSpeed(state, id(block))!
  return speed === Infinity ? speed : Math.trunc(65535 * speed)
}

test('blocks and tools, as servers of 1.16.201 and 1.26.51 have said it', () => {
  assert.deepEqual(['stone', 'dirt', 'iron_ore', 'obsidian', 'web', 'torch', 'bedrock'].map(block => said(block)), [436, 4369, 218, 18, 163, Infinity, 0])
  assert.deepEqual(['wooden', 'stone', 'iron', 'golden', 'diamond', 'netherite'].map(made => said('stone', `${made}_pickaxe`)), [2912, 5825, 8738, 17476, 11650, 13107])
  assert.deepEqual([said('iron_ore', 'wooden_pickaxe'), said('iron_ore', 'stone_pickaxe'), said('dirt', 'iron_pickaxe'), said('stone', 'iron_axe'), said('stone', 'stick')], [436, 2912, 4369, 436, 436])
  assert.deepEqual(['web', 'oak_leaves', 'melon_block', 'stone', 'bamboo'].map(block => said(block, 'iron_sword')).slice(0, 4), [8191, 16383, 3276, 436])
  assert.deepEqual(['web', 'white_wool', 'oak_leaves', 'stone'].map(block => said(block, 'shears')), [8191, 13653, 163837, 436])
  assert.deepEqual([said('dirt', undefined, { version: '1.16.201' }), said('grass', undefined, { version: '1.16.201' })], [4369, 3640])
})

test('enchantments, effects, water and the air', () => {
  const pickaxe = (block: string, more: Parameters<typeof said>[2]) => said(block, 'iron_pickaxe', more)
  assert.deepEqual([1, 3, 5].map(efficiency => pickaxe('stone', { efficiency })), [11650, 23301, 46602])
  assert.equal(pickaxe('dirt', { efficiency: 5 }), 4369)
  assert.deepEqual([[3, 1], [3, 2], [4, 1], [4, 2], [4, 3], [26, 1]].map(([id, level]) => pickaxe('stone', { effects: { [id!]: level! } })), [12582, 17615, 1834, 385, 80, 12582])
  assert.equal(pickaxe('stone', { effects: { 3: 2, 4: 1 } }), 3699)
  const riding = { entityId: 9n, driver: true, angularVelocity: 0 }, abilities = { ...stateOf().player.abilities, flying: true }
  assert.deepEqual([pickaxe('stone', { player: { onGround: false } }), pickaxe('stone', { player: { riding } }), pickaxe('stone', { player: { onGround: false, abilities } })], [1747, 1747, 8738])
  assert.deepEqual([pickaxe('stone', { water: true }), pickaxe('stone', { water: 'in a block' }), pickaxe('stone', { water: true, aqua: true })], [1747, 1747, 8738])
})

test('the arm swings again after half a swing, which haste makes shorter and fatigue longer', () => {
  const ticks = (...effects: Array<[number, number]>) => swingTicks({ effects: new Map(effects.map(([id, level]) => [id, { amplifier: level - 1, duration: 100 }])) })
  assert.deepEqual([ticks(), ticks([3, 1]), ticks([3, 2]), ticks([26, 1]), ticks([3, 9])], [4n, 3n, 3n, 3n, 1n])
  assert.deepEqual([ticks([4, 1]), ticks([4, 2]), ticks([4, 3]), ticks([3, 1], [4, 3])], [5n, 6n, 7n, 3n])
})

test('a pickaxe of a make that is not known is as good as the hand', () => { assert.equal(said('stone', 'own_pickaxe'), 436) })

test('a block that minecraft-data does not know', () => {
  const state = stateOf()
  state.globals.registry.blockStatesByStateId[999_999] = { name: 'own:block', states: {} }
  assert.equal(digSpeed(state, 999_999), undefined)
})
