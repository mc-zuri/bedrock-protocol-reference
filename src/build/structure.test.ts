import assert from 'node:assert/strict'
import { test } from 'node:test'
import nbt from 'prismarine-nbt'
import { building } from '../../test/support/building.ts'
import { builderOf, scene, worldOf } from '../../test/support/scene.ts'
import { compound, compounds, int, root } from '../protocol/nbt.ts'
import type { Tag } from '../protocol/packets.ts'
import { Structure } from './structure.ts'

const cellsOf = (structure: Structure) => { const { x, y, z } = structure.size; return Array.from({ length: x * y * z }, (_, i) => structure.at({ x: Math.floor(i / y / z), y: Math.floor(i / z) % y, z: i % z })) }

test('a building is the same after it was a file', () => {
  for (const version of ['1.16.201', '1.26.70']) {
    const structure = scene(version), again = Structure.read(structure.write())
    assert.deepEqual([again.size, again.materials()], [{ x: 9, y: 4, z: 9 }, structure.materials()])
    assert.deepEqual(cellsOf(again), cellsOf(structure))
    assert.ok(cellsOf(again).some(part => part?.entity?.['Text']), 'no text of the sign')
  }
})

test('says what it takes: a door once, two slabs twice, and the color of a bed', () => {
  const counts = new Map(scene('1.21.42').materials().map(({ name, count }) => [name, count]))
  assert.deepEqual(['wooden_door', 'oak_slab', 'bed[color=14]', 'redstone', 'air'].map(name => counts.get(name)), [2, 6, 1, 2, undefined])
  assert.ok(scene('1.16.201').materials().some(({ name }) => name === 'planks[wood_type=oak]'))
})

test('copies between any two corners', () => {
  const { world, put } = builderOf('1.21.42')
  for (let x = 1; x < 3; x++) for (let z = 1; z < 4; z++) put({ x, y: 5, z }, x === 1 ? 'stone' : 'dirt')
  const structure = Structure.of(world, { x: 2, y: 5, z: 1 }, { x: 1, y: 5, z: 3 })
  assert.deepEqual([structure.size, structure.at({ x: 0, y: 0, z: 0 })!.block.name, structure.at({ x: 1, y: 0, z: 2 })!.block.name], [{ x: 2, y: 1, z: 3 }, 'stone', 'dirt'])
  assert.deepEqual([structure.at({ x: 2, y: 0, z: 0 }), structure.at({ x: 0, y: -1, z: 0 })], [undefined, undefined])
})

test('takes no blocks that the server has not sent', () => {
  assert.throws(() => Structure.of(worldOf('1.21.42'), { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }), /has not sent the block at 0 0 0/)
})

/** A file of one row. */
function file (cells: number[], blocks: Array<Record<string, Tag>>, data?: Record<string, Tag>): Buffer {
  const ints = (value: number[]) => ({ type: 'list', value: { type: 'int', value } }) as unknown as Tag
  return nbt.writeUncompressed(root({ size: ints([cells.length, 1, 1]), structure: compound({
    block_indices: { type: 'list', value: { type: 'list', value: [{ type: 'int', value: cells }] } } as unknown as Tag,
    palette: compound({ default: compound({ block_palette: compounds(blocks), ...data && { block_position_data: compound(data) } }) })
  }) }) as Parameters<typeof nbt.writeUncompressed>[0], 'little')
}

test('where a file says nothing, nothing is said', () => {
  const name = (value: string): Tag => ({ type: 'string', value })
  const structure = Structure.read(file([-1, 0, 1, 2], [{ name: name('minecraft:structure_void') }, { name: name('minecraft:stone') }, { version: int(1) }], { 2: compound({ tick: int(1) }), 3: int(1) }))
  assert.deepEqual([0, 1, 2, 3].map(x => structure.at({ x, y: 0, z: 0 })), [undefined, undefined, { block: { name: 'stone', states: {} }, entity: undefined }, { block: { name: '', states: {} }, entity: undefined }])
  assert.deepEqual(structure.materials().map(({ count }) => count), [1, 1])
})

test('a file need not say anything of chests', () => {
  assert.deepEqual(Structure.read(file([0], [{ name: { type: 'string', value: 'stone' } }], undefined)).size, { x: 1, y: 1, z: 1 })
})

test('says when it is no such file', () => {
  for (const bytes of [Buffer.from('no nbt'), nbt.writeUncompressed(root({}) as Parameters<typeof nbt.writeUncompressed>[0], 'little'), file([4], [])]) assert.throws(() => Structure.read(bytes), /no .mcstructure file/)
})

test('designs one of its own, with the states that are not as usual', () => {
  const { client: { world } } = building({}), stairs = { name: 'minecraft:oak_stairs', states: { weirdo_direction: 2 } }
  const structure: Structure = world.design({ x: 3, y: 1, z: 1 }, ({ x }) => [stairs, 'stone'][x]), kinds = [0, 1, 2].map(x => structure.at({ x, y: 0, z: 0 })?.block)
  assert.deepEqual(kinds, [{ name: 'oak_stairs', states: { weirdo_direction: 2, upside_down_bit: 0 } }, { ...kinds[1], name: 'stone' }, undefined])
  assert.deepEqual(Structure.read(structure.write()).materials(), [{ name: 'oak_stairs', count: 1 }, { name: 'stone', count: 1 }])
  const one = { x: 1, y: 1, z: 1 }
  assert.throws(() => world.design(one, () => 'marmalade'), /no block marmalade/)
  assert.throws(() => world.design(one, () => ({ name: 'oak_stairs', states: { half: 'top' } })), /There is no oak_stairs with {"half":"top"}: it has {.*weirdo_direction/)
})
