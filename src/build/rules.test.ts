import assert from 'node:assert/strict'
import { suite, test } from 'node:test'
import type { BlockKind } from '../state/world.ts'
import { decided, followsLook, gives, isDouble, itemName, leaves, matches, mayGive, otherHalf, turnsTo, variantsOf, whyNot, type Click } from './rules.ts'

const kind = (name: string, states: BlockKind['states'] = {}): BlockKind => ({ name, states })
/** On the ground, looking to the north, from the south. */
const click = (more: Partial<Click> = {}): Click => ({ face: 1, look: 2, towards: 3, high: false, yaw: 180, ...more })
const one = (block: BlockKind, more?: Partial<Click>) => Object.values(decided(block, click(more)))[0]

suite('what a click decides', () => {
  const cases: Array<[string, BlockKind, Partial<Click>, unknown]> = [
    ['a log stands on the ground', kind('oak_log', { pillar_axis: 'x' }), {}, 'y'],
    ['and lies at a side', kind('oak_log', { pillar_axis: 'y' }), { face: 5 }, 'x'],
    ['a block of quartz does not lie', kind('quartz_block', { chisel_type: 'smooth', pillar_axis: 'y' }), { face: 5 }, 'y'],
    ['its pillar does', kind('quartz_block', { chisel_type: 'lines', pillar_axis: 'y' }), { face: 2 }, 'z'],
    ['a slab at the ceiling is an upper one', kind('oak_slab', { 'minecraft:vertical_half': 'top' }), { face: 0 }, 'top'],
    ['and one on the ground a lower one', kind('oak_slab', { 'minecraft:vertical_half': 'top' }), { high: true }, 'bottom'],
    ['old slabs have a bit for that', kind('wooden_slab', { top_slot_bit: 0 }), { face: 3, high: true }, 1],
    ['stairs go up to where the player looks', kind('oak_stairs', { weirdo_direction: 0 }), { look: 5 }, 0],
    ['between two sides nobody knows', kind('oak_stairs', { weirdo_direction: 0 }), { look: undefined }, undefined],
    ['they hang at the ceiling', kind('oak_stairs', { upside_down_bit: 0 }), { face: 0 }, 1],
    ['a torch stands', kind('torch', { torch_facing_direction: 'top' }), {}, 'top'],
    ['a torch leans on its wall', kind('torch', { torch_facing_direction: 'top' }), { face: 3 }, 'north'],
    ['no torch hangs', kind('torch', { torch_facing_direction: 'top' }), { face: 0 }, undefined],
    ['a lever at a wall', kind('lever', { lever_direction: 'south' }), { face: 3 }, 'south'],
    ['a lever on the ground', kind('lever', { lever_direction: 'south' }), {}, 'up_north_south'],
    ['a lever at the ceiling', kind('lever', { lever_direction: 'south' }), { face: 0, look: 4 }, 'down_east_west'],
    ['a lever between two sides', kind('lever', { lever_direction: 'south' }), { look: undefined }, undefined],
    ['a sign looks at the player', kind('standing_sign', { ground_sign_direction: 0 }), { yaw: 180 }, 0],
    ['and in sixteenths', kind('standing_sign', { ground_sign_direction: 0 }), { yaw: -90 }, 4],
    ['near the border nobody knows', kind('standing_sign', { ground_sign_direction: 0 }), { yaw: 190 }, undefined],
    ['no sign stands at a wall', kind('standing_sign', { ground_sign_direction: 0 }), { face: 2 }, undefined],
    ['a ladder', kind('ladder', { facing_direction: 2 }), { face: 4 }, 4],
    ['no ladder lies', kind('ladder', { facing_direction: 2 }), {}, undefined],
    ['a button', kind('stone_button', { facing_direction: 2 }), {}, 1],
    ['an end rod looks into its wall', kind('end_rod', { facing_direction: 2 }), { face: 4 }, 5],
    ['and up from the ground', kind('end_rod', { facing_direction: 2 }), {}, 1],
    ['a hopper goes down', kind('hopper', { facing_direction: 2 }), {}, 0],
    ['or into what it is put against', kind('hopper', { facing_direction: 2 }), { face: 2 }, 3],
    ['amethyst', kind('amethyst_cluster', { 'minecraft:block_face': 'up' }), { face: 2 }, 'north'],
    ['an observer looks away from the player', kind('observer', { 'minecraft:facing_direction': 'up' }), {}, 'north'],
    ['if that is certain', kind('observer', { facing_direction: 1 }), { towards: undefined }, undefined],
    ['a piston has it the other way at a side', kind('piston', { facing_direction: 1 }), {}, 2],
    ['but not up', kind('sticky_piston', { facing_direction: 1 }), { towards: 1 }, 1],
    ['a dispenser looks at the player', kind('dispenser', { facing_direction: 1 }), {}, 3],
    ['an old chest', kind('chest', { facing_direction: 2 }), {}, 3],
    ['a trapdoor', kind('trapdoor', { direction: 0 }), {}, 2],
    ['a door', kind('wooden_door', { direction: 0, upper_block_bit: 0 }), {}, 3],
    ['a new door', kind('wooden_door', { 'minecraft:cardinal_direction': 'south', upper_block_bit: 0 }), {}, 'east'],
    ['a bed', kind('bed', { direction: 0 }), {}, 2],
    ['a campfire', kind('campfire', { 'minecraft:cardinal_direction': 'south' }), {}, 'north'],
    ['an old anvil', kind('anvil', { direction: 0 }), {}, 3],
    ['a new anvil', kind('anvil', { 'minecraft:cardinal_direction': 'south' }), {}, 'west'],
    ['a bell on the ground', kind('bell', { attachment: 'standing' }), {}, 'standing'],
    ['a bell at the ceiling', kind('bell', { attachment: 'standing' }), { face: 0 }, 'hanging'],
    ['a bell at a wall', kind('bell', { attachment: 'standing' }), { face: 2 }, 'side'],
    ['a bell between two walls', kind('bell', { attachment: 'multiple' }), { face: 2 }, 'multiple'],
    ['a grindstone at a wall', kind('grindstone', { direction: 0 }), { face: 2 }, 2],
    ['a grindstone on the ground', kind('grindstone', { direction: 0 }), {}, 0],
    ['an old repeater', kind('unpowered_repeater', { direction: 0 }), {}, 0],
    ['a new furnace', kind('furnace', { 'minecraft:cardinal_direction': 'south' }), {}, 'south'],
    ['a lantern', kind('lantern', { hanging: 0 }), { face: 0 }, 1]
  ]
  for (const [name, block, more, so] of cases) test(name, () => { assert.equal(one(block, more), so) })
})

test('a click gives a block when all that it decides is right', () => {
  const stairs = kind('oak_stairs', { weirdo_direction: 3, upside_down_bit: 0 })
  assert.deepEqual([gives(stairs, click()), gives(stairs, click({ look: 3 })), gives(kind('stone'), click({ face: 4 }))], [true, false, true])
  // these take the ground, or a wall
  assert.deepEqual([kind('bed'), kind('wooden_door'), kind('standing_sign'), kind('wall_sign')].map(block => [gives(block, click()), gives(block, click({ face: 2 }))]), [[true, false], [true, false], [true, false], [false, true]])
  assert.deepEqual([mayGive(kind('ladder', { facing_direction: 4 }), 4), mayGive(kind('ladder', { facing_direction: 4 }), 1)], [true, false])
  assert.deepEqual([followsLook(stairs), followsLook(kind('stone'))], [true, false])
})

test('a gate opens away from the player: it turns round when that comes from the wrong side', () => {
  const old = kind('fence_gate', { direction: 2 }), now = kind('fence_gate', { 'minecraft:cardinal_direction': 'north' })
  for (const gate of [old, now]) assert.deepEqual(([2, 3, 4, 5, undefined] as const).map(look => leaves(gate, click({ look }))), [true, false, true, true, false])
  assert.ok(leaves(kind('lever'), click()))
})

test('two halves know each other', () => {
  assert.deepEqual(otherHalf(kind('wooden_door', { upper_block_bit: 0 })), { isSecond: false, towards: 1 })
  assert.deepEqual(otherHalf(kind('iron_door', { upper_block_bit: 1 })), { isSecond: true, towards: 0 })
  assert.deepEqual(otherHalf(kind('bed', { head_piece_bit: 0, direction: 2 })), { isSecond: false, towards: 2 })
  assert.deepEqual(otherHalf(kind('bed', { head_piece_bit: 1, direction: 2 })), { isSecond: true, towards: 3 })
  assert.equal(otherHalf(kind('trapdoor')), undefined)
})

test('the item has another name than some blocks', () => {
  assert.deepEqual(['powered_repeater', 'redstone_wire', 'wall_sign', 'darkoak_standing_sign', 'birch_wall_sign', 'lit_furnace', 'double_wooden_slab', 'oak_double_slab', 'trip_wire', 'stone'].map(itemName),
    ['repeater', 'redstone', 'oak_sign', 'dark_oak_sign', 'birch_sign', 'furnace', 'wooden_slab', 'oak_slab', 'string', 'stone'])
  assert.deepEqual([isDouble(kind('oak_double_slab')), isDouble(kind('oak_slab'))], [true, false])
  assert.deepEqual(variantsOf(kind('log', { old_log_type: 'oak', pillar_axis: 'y' })), [['old_log_type', 'oak']])
})

test('says why the player does not place a block', () => {
  const why = (block: BlockKind, usual: BlockKind | undefined = block) => whyNot(block, usual)
  assert.equal(whyNot(kind('new_block'), undefined), 'this version has no such block')
  assert.match(why(kind('water'))!, /nobody/)
  assert.match(why(kind('iron_door', { open_bit: 1 }))!, /power/)
  assert.match(why(kind('candle', { 'minecraft:candles': 2 }), kind('candle', { 'minecraft:candles': 0 }))!, /more than a click: candles is 2/)
  assert.deepEqual([why(kind('iron_door', { open_bit: 1, upper_block_bit: 1 })), why(kind('stone')), why(kind('planks', { wood_type: 'birch' }), kind('planks', { wood_type: 'oak' }))], [undefined, undefined, undefined])
})

test('compares what the player can decide', () => {
  const door = (lower: BlockKind['states']) => kind('wooden_door', { direction: 0, door_hinge_bit: 0, open_bit: 0, upper_block_bit: 0, ...lower })
  assert.ok(matches(kind('unpowered_repeater', { repeater_delay: 1 }), kind('powered_repeater', { repeater_delay: 1 })), 'power is not compared')
  assert.ok(matches(door({}), door({ door_hinge_bit: 1 })), 'the upper half has the hinge')
  assert.ok(!matches(door({}), door({ direction: 1 })))
  assert.ok(matches(door({ upper_block_bit: 1 }), door({ upper_block_bit: 1, direction: 1, open_bit: 1 })))
  assert.ok(matches(kind('oak_double_slab', { 'minecraft:vertical_half': 'top' }), kind('oak_double_slab', { 'minecraft:vertical_half': 'bottom' })))
  assert.ok(!matches(kind('oak_double_slab'), kind('oak_slab')) && !matches(kind('stone'), kind('dirt')))
  assert.ok(matches(kind('bell', { attachment: 'multiple' }), kind('bell', { attachment: 'side' })))
  assert.ok(matches(kind('stone', { old: 1 }), kind('stone')), 'this version has no such state')
})

test('counts the clicks that change a block', () => {
  const repeater = (repeater_delay: number) => kind('unpowered_repeater', { repeater_delay })
  assert.deepEqual([turnsTo(repeater(3), repeater(1)), turnsTo(repeater(0), repeater(3)), turnsTo(repeater(1), repeater(1)), turnsTo(repeater(1), kind('stone'))], [2, 1, undefined, undefined])
  const gate = (open_bit: number, direction = 0) => kind('fence_gate', { open_bit, direction })
  assert.deepEqual([turnsTo(gate(1), gate(0)), turnsTo(gate(1), gate(0, 1)), turnsTo(kind('iron_door', { open_bit: 1 }), kind('iron_door', { open_bit: 0 }))], [1, undefined, undefined])
})
