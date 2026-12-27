import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ItemCodec, fullName, shortName, type Ingredient, type PacketItem } from './items.ts'
import { int, root } from './nbt.ts'
import { versionInfo } from './version-info.ts'
import { ITEMS, globalsOf } from '../../test/support/fake.ts'

const { items } = globalsOf('1.21.42', ['ender_pearl'])
const raw = (fields: object) => fields as PacketItem

test('names, with and without the namespace', () => {
  assert.deepEqual([shortName('minecraft:stick'), shortName('mod:stick'), fullName('stick'), fullName('mod:stick')], ['stick', 'mod:stick', 'minecraft:stick', 'mod:stick'])
})

test('what is known of an item', () => {
  assert.deepEqual([items.networkId('minecraft:stick'), items.has('stick'), items.has('cake')], [ITEMS.stick, true, false])
  assert.deepEqual([items.stackSize('ender_pearl'), items.stackSize('no_such'), items.durability('iron_sword'), items.durability('no_such')], [16, 64, 250, undefined])
  assert.deepEqual([items.displayName('iron_sword'), items.displayName('no_such')], ['Iron Sword', 'no_such'])
  assert.throws(() => items.networkId('cake'), /no item "cake"/)
  assert.throws(() => new ItemCodec(versionInfo('1.21.42')).networkId('stick'), /no item "stick"/) // nothing is known before the server has said it
})

test('read: an empty slot, and an item that has no name', () => {
  assert.deepEqual([items.read(undefined), items.read(raw({ network_id: 0 })), items.read(raw({ item: { network_id: 0 }, stack_id: 5 }))], [undefined, undefined, undefined])
  assert.equal(items.read(raw({ network_id: 4000, count: 1 }))?.name, 'unknown:4000')
})

test('read: an item is no molang and no tag', () => {
  for (const type of ['molang', 'item_tag']) assert.throws(() => globalsOf('1.26.70').items.read({ type, count: 1 } as unknown as PacketItem), new RegExp(`cannot be a ${type}`))
})

test('start: a list without items is no list', () => {
  const items = new ItemCodec(versionInfo('1.21.60'))
  items.start({ itemstates: [] } as unknown as Parameters<ItemCodec['start']>[0])
  assert.equal(items.has('stick'), false)
})

test('read: the stack id in every form', () => {
  const item = { network_id: ITEMS.stick, count: 2 }
  assert.deepEqual([{ ...item, stack_id: 5 }, { ...item, stack_id: { id: 5 } }, { item, runtime_id: 5 }, { item, stack_id: 5 }, item, { item }].map(i => items.read(raw(i))?.stackId), [5, 5, 5, 5, 0, 0])
})

test('read: the count and metadata of 1.16 in one number, an item with a name, and all that it can have', () => {
  assert.deepEqual(items.read(raw({ network_id: ITEMS.planks, auxiliary_value: 4 << 8 | 10 })), { name: 'planks', count: 10, metadata: 4, stackId: 0 })
  const nbt = root({ Damage: int(1) })
  assert.deepEqual(items.read(raw({ type: 'name', name: 'minecraft:stick', count: 1, metadata: 2, block_runtime_id: 9, extra: { nbt: { version: 1, nbt }, can_place_on: ['a'], can_destroy: ['b'], blocking_tick: 3n } })),
    { name: 'stick', count: 1, metadata: 2, stackId: 0, nbt, blockId: 9, canPlaceOn: ['a'], canDestroy: ['b'], blockingTick: 3n })
  assert.equal(items.read(raw({ type: 'name', count: 1 }))?.name, '')
})

test('read: which kind a block is, by its block id', () => {
  const { items } = globalsOf('1.20.10')
  items.start({ itemstates: Object.entries(ITEMS).map(([name, runtime_id]) => ({ name: `minecraft:${name}`, runtime_id })) })
  const states = items.registry.blocksByName['planks']?.states ?? []
  assert.ok(states.length > 4)
  const variants = [states[4], states[0], 99999999].map(block_runtime_id => items.read(raw({ network_id: ITEMS.planks, count: 1, block_runtime_id }))?.variant)
  assert.deepEqual(variants, [4, undefined, undefined])
  assert.equal(items.read(raw({ network_id: ITEMS.stick, count: 1, block_runtime_id: 5 }))?.variant, undefined) // not a block
})

test('writePlain and writeDescriptor: what is not known of an item is 0', () => {
  const plain = items.writePlain({ name: 'stick', count: 2 })
  assert.deepEqual([plain.network_id, 'metadata' in plain && plain.metadata, plain.block_runtime_id], [ITEMS.stick, 0, 0])
  const nbt = root({ Damage: int(1) })
  const full = items.writePlain({ name: 'stick', count: 2, metadata: 3, blockId: 9, nbt })
  assert.deepEqual([full.block_runtime_id, full.extra], [9, { has_nbt: true, nbt: { version: 1, nbt }, can_place_on: [], can_destroy: [], blocking_tick: 0n }])
  assert.deepEqual([{ variant: 3 }, { metadata: 2, variant: 3 }, { blockId: 9 }].map(more => { const { metadata, block_runtime_id: id } = items.writeDescriptor({ name: 'planks', count: 1, ...more }); return [metadata, id] }), [[3, 0], [2, 0], [0, 9]])
})

test('writePlain: 1.16 has count and metadata in one number, and a 64-bit number as a bigint', () => {
  const { items } = globalsOf('1.16.210')
  const blockingTick = Object.assign([0, 7] as [number, number], { valueOf: () => 7n })
  const write = (more: object) => items.writePlain({ name: 'planks', count: 10, ...more }) as { auxiliary_value?: number, blocking_tick?: unknown }
  assert.deepEqual([write({ metadata: 4 }).auxiliary_value, write({}).auxiliary_value], [4 << 8 | 10, 10])
  assert.deepEqual([write({ blockingTick }).blocking_tick, write({ blockingTick: 8n }).blocking_tick], [7n, 8n])
})

test('writeHeld: something or nothing, without its stack id', () => {
  const held = (version: string, packet: 'click' | 'select', item?: Parameters<ItemCodec['writeHeld']>[0]) => {
    const { has_stack_id: has, count, metadata, block_runtime_id: block, auxiliary_value: auxiliary } = globalsOf(version).items.writeHeld(item, packet) as Record<string, unknown>
    return { has, count, metadata, block, auxiliary }
  }
  const stick = { name: 'stick', count: 2, metadata: 1, blockId: 9 }
  assert.deepEqual(held('1.21.42', 'click', stick), { has: 0, count: 2, metadata: 1, block: 9, auxiliary: undefined })
  assert.deepEqual(held('1.26.70', 'click', stick), { has: false, count: 2, metadata: 1, block: 9, auxiliary: undefined })
  assert.deepEqual(held('1.26.70', 'select', { name: 'stick', count: 2 }), { has: false, count: 2, metadata: 0, block: 0, auxiliary: undefined })
  assert.deepEqual(held('1.26.70', 'select'), { has: false, count: 0, metadata: 0, block: 0, auxiliary: undefined })
  assert.equal(held('1.16.210', 'click', stick).auxiliary, 1 << 8 | 2)
  assert.equal(held('1.16.210', 'click').auxiliary, undefined)
})

const INGREDIENTS: Ingredient[] = [
  { type: 'item', name: 'stick', metadata: 3, count: 1 }, { type: 'item', name: 'stick', metadata: undefined, count: 2 },
  { type: 'tag', tag: 'minecraft:planks', count: 1 }, { type: 'molang', expression: 'q.any', version: 5, count: 1 }, { type: 'empty', count: 0 }
]

test('ingredients are read as they were written, by number and by name', () => {
  const alias: Ingredient = { type: 'alias', name: 'planks', count: 1 }
  assert.deepEqual([...INGREDIENTS, alias].map(i => items.readIngredient(items.writeIngredient(i))), [...INGREDIENTS, alias])
  assert.deepEqual(INGREDIENTS.map(i => items.readIngredient(items.writeNamedIngredient(i))), INGREDIENTS)
  assert.throws(() => items.writeNamedIngredient(alias), /cannot name the alias planks/)
})

test('ingredients before 1.19.30, and by a name that has the metadata', () => {
  type Raw = Parameters<ItemCodec['readIngredient']>[0]
  const read = (fields: object) => items.readIngredient(fields as Raw)
  assert.deepEqual(read({ network_id: ITEMS.stick, network_data: 32767, count: 1 }), { type: 'item', name: 'stick', metadata: undefined, count: 1 })
  assert.deepEqual(read({ network_id: 0 }), { type: 'empty', count: 0 })
  assert.deepEqual(read({ type: 'string_id_meta', name: 'minecraft:acacia_planks:0', metadata: 0, count: 1 }), { type: 'item', name: 'acacia_planks', metadata: 0, count: 1 })
  assert.deepEqual(['name', 'item_tag', 'molang', 'complex_alias'].map(type => read({ type, count: 1 })), [
    { type: 'item', name: '', metadata: undefined, count: 1 }, { type: 'tag', tag: '', count: 1 }, { type: 'molang', expression: '', version: 0, count: 1 }, { type: 'alias', name: '', count: 1 }
  ])
})

test('until 1.16.210 an item does not say its block: it follows from the metadata', () => {
  const { items, registry } = globalsOf('1.16.201'), planks = registry.blocksByName['planks']!
  planks.states = [70, 71, 72, 73, 74]
  const blockOf = (name: string, metadata: number) => items.read({ network_id: registry.itemsByName[name]!.id, auxiliary_value: metadata << 8 | 1, has_nbt: 0, can_place_on: [], can_destroy: [] } as never)?.blockId
  assert.deepEqual([blockOf('planks', 0), blockOf('planks', 4), blockOf('planks', 99), blockOf('stick', 0)], [70, 74, planks.defaultState, undefined])
})
