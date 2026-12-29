// Buildings: designs them, copies them, reads them from files, and puts them up.
import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { otherHalf } from '../../../src/build/rules.ts'
import { ActionError, type Client, Structure, type Drawn, type Vec3 } from '../../../src/index.ts'
import { add, directionOf } from '../../../src/client/look.ts'
import { action, asks, cellOf, quick, type Tool } from '../tool.ts'
import { structureText } from '../words.ts'

const SIDE = 64
/** Chests so far from the player are its own for a building. */
const AROUND = 16
const CHEST = /^((trapped_)?chest|barrel)$/
const design = z.string().describe('The name of the building')
const corner = z.object(cellOf)
const parts = z.array(z.object({ from: corner, to: corner.optional().describe('Default: only one block'), block: z.string().describe('As stone or oak_stairs; air clears'), states: z.record(z.string(), z.union([z.string(), z.number()])).optional().describe('Those that are not as usual; an error says which there are') })).min(1)

function drawn ({ world }: Client, all: z.infer<typeof parts>): Structure {
  const cells = new Map<string, Drawn>(), size = { x: 1, y: 1, z: 1 }, key = ({ x, y, z: along }: Vec3) => `${x} ${y} ${along}`
  const put = (cell: Vec3, block: Drawn) => {
    if (Object.values(cell).some(n => n < 0 || n >= SIDE)) throw new ActionError('not_possible', `${key(cell)} is not between 0 and ${SIDE - 1}`)
    cells.set(key(cell), block)
    for (const axis of ['x', 'y', 'z'] as const) size[axis] = Math.max(size[axis], cell[axis] + 1)
  }
  for (const { from, to = from, block: name, states } of all) {
    // it says too when there is no such block
    const { block } = world.design({ x: 1, y: 1, z: 1 }, () => ({ name, states })).at({ x: 0, y: 0, z: 0 })!, half = otherHalf(block)
    for (let x = Math.min(from.x, to.x); x <= Math.max(from.x, to.x); x++) for (let y = Math.min(from.y, to.y); y <= Math.max(from.y, to.y); y++) for (let along = Math.min(from.z, to.z); along <= Math.max(from.z, to.z); along++) {
      put({ x, y, z: along }, block)
      if (half && !half.isSecond) put(add({ x, y, z: along }, directionOf(half.towards)), { name: block.name, states: { ...block.states, ['upper_block_bit' in block.states ? 'upper_block_bit' : 'head_piece_bit']: 1 } })
    }
  }
  return world.design(size, cell => cells.get(key(cell)))
}

export const building: Tool[] = [
  asks('design_building', 'Describes a building for build: parts that are filled one after the other, a later one over an earlier one. Its lowest corner is 0 0 0. A wall is hollow when a part of air is put into it. The second half of a door or a bed comes by itself.', { design, parts },
    ({ client, designs }, { design: name, parts: all }) => {
      const structure = drawn(client, all)
      designs.set(name, structure)
      return structureText(structure)
    }),
  asks('copy_building', 'Keeps what stands between two corners, to build it again', { design, from: corner, to: corner }, ({ client, designs }, { design: name, from, to }) => {
    const structure = client.world.copy(from, to)
    designs.set(name, structure)
    return structureText(structure)
  }),
  quick('read_building', 'Reads a building from an .mcstructure file of this computer', { design, file: z.string().describe('Its whole path') }, async ({ designs }, { design: name, file }) => {
    if (!file.toLowerCase().endsWith('.mcstructure')) throw new ActionError('not_possible', 'Only .mcstructure files are read')
    const structure = Structure.read(await readFile(file))
    designs.set(name, structure)
    return structureText(structure)
  }),
  action('build', 'Puts up a building with its lowest corner at a block. The player needs the blocks and some dirt for a scaffold, itself or in chests. One that was stopped goes on when it is asked for again.', {
    design, ...cellOf, turns: z.int().min(0).max(3).optional().describe('Quarters with the clock'), chests: z.boolean().optional().describe(`Takes what is missing from the chests within ${AROUND} blocks`)
  }, async ({ client: { player, world, events }, designs, scaffolds }, { design: name, x, y, z: along, turns = 0, chests = false }, signal, tell) => {
    const structure = designs.get(name), key = `${name} ${x} ${y} ${along} ${turns}`
    if (!structure) throw new ActionError('not_possible', `There is no building ${name}: ${[...designs.keys()].join(', ') || 'use design_building, copy_building or read_building first'}`)
    const stop = events.on('buildProgress', ({ done, total, scaffold }) => {
      scaffolds.set(key, scaffold)
      tell(`${done} of ${total}`)
    })
    try {
      const { placed, skipped, left } = await player.build(structure, {
        at: { x, y, z: along }, turns: turns as 0, signal, left: scaffolds.get(key) ?? [], ...chests && { chests: world.findBlocks(CHEST, { distance: AROUND, count: 64 }).map(({ position }) => position) }
      })
      scaffolds.delete(key)
      return [`Placed ${placed} blocks`, ...skipped.map(({ block, position, why }) => `Not ${block} at ${position.x} ${position.y} ${position.z}: ${why}`), ...left.length ? [`${left.length} blocks of the scaffold are left`] : []].join('\n')
    } finally { stop() }
  })
]
