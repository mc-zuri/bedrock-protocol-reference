// Finds, reads, breaks, places and clicks blocks.
import { z } from 'zod'
import { ActionError, BlockFace, type Block, type Client, type Vec3 } from '../../../src/index.ts'
import { action, asks, at, cellOf, item, quick, type Tool } from '../tool.ts'
import { formText } from './form-text.ts'
import { far, itemText, place } from '../words.ts'

/** So many cells at once an AI can read. */
const MOST = 4096
const SIGNS = '#@%&*+=~$!?<>^:;|ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
const FACES = { down: BlockFace.Down, up: BlockFace.Up, north: BlockFace.North, south: BlockFace.South, west: BlockFace.West, east: BlockFace.East }
const face = z.enum(['down', 'up', 'north', 'south', 'west', 'east']).optional().describe('Of that block. Default: up. North is -z, east is +x')

const kindText = ({ name, states }: Block): string => { const said = Object.entries(states).map(([key, value]) => `${key}=${value}`); return `${name}${said.length ? `[${said.join(',')}]` : ''}` }

/** Layer after layer from below, as a map: a letter for each kind of block, and a dot for air. */
function mapOf ({ world }: Client, from: Vec3, to: Vec3): string {
  const low = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), z: Math.min(from.z, to.z) }, high = { x: Math.max(from.x, to.x), y: Math.max(from.y, to.y), z: Math.max(from.z, to.z) }
  if ((high.x - low.x + 1) * (high.y - low.y + 1) * (high.z - low.z + 1) > MOST) throw new ActionError('not_possible', `That is more than ${MOST} blocks`)
  const known = new Map<string, string>([['air', '.'], ['not sent', ' ']]), layers: string[] = []
  for (let y = low.y; y <= high.y; y++) {
    const rows: string[] = []
    for (let z1 = low.z; z1 <= high.z; z1++) {
      let row = ''
      for (let x = low.x; x <= high.x; x++) {
        const block = world.blockAt({ x, y, z: z1 }), kind = block ? kindText(block) : 'not sent'
        if (!known.has(kind)) known.set(kind, SIGNS[known.size - 2] ?? '/')
        row += known.get(kind)!
      }
      rows.push(row)
    }
    layers.push(`y ${y}:\n${rows.join('\n')}`)
  }
  return [`Each row goes from x ${low.x} to ${high.x}, and the rows from z ${low.z} to ${high.z}.`, ...[...known].slice(2).map(([kind, sign]) => `${sign} ${kind}`), ...layers].join('\n')
}

export const blocks: Tool[] = [
  asks('find_blocks', 'The nearest blocks of a kind', {
    name: z.string().describe('As chest, or a part of the names with *: *_log'), distance: z.number().max(64).optional().describe('Default: 32'), count: z.int().max(64).optional().describe('Default: 8')
  }, ({ client: { world, player } }, { name, distance = 32, count = 8 }) => {
    const wanted = new RegExp(`^${name.replace('minecraft:', '').split('*').map(part => part.replace(/\W/g, '\\$&')).join('.*')}$`), { x, y, z: along } = player.position
    return world.findBlocks(wanted, { distance, count }).map(block => `${kindText(block)} at ${place(block.position)}, ${far(Math.hypot(block.position.x + 0.5 - x, block.position.y - y, block.position.z + 0.5 - along))}`).join('\n') || `No ${name} within ${distance} blocks`
  }),
  asks('read_blocks', `All blocks between two corners as maps, layer by layer: up to ${MOST}`, { fromX: z.int(), fromY: z.int(), fromZ: z.int(), toX: z.int(), toY: z.int(), toZ: z.int() },
    ({ client }, { fromX, fromY, fromZ, toX, toY, toZ }) => mapOf(client, { x: fromX, y: fromY, z: fromZ }, { x: toX, y: toY, z: toZ })),
  action('dig', 'Breaks a block within reach, with the best tool that the player has', cellOf, async ({ client: { player, world } }, block, signal) => {
    const cell = at(block), before = world.blockAt(cell)
    await player.equipBestTool(cell, { signal })
    await player.dig(cell, { signal })
    return `The ${before?.name} is gone`
  }),
  action('place', 'Places a block of the player against a face of another block', { item, ...cellOf, face }, async ({ client: { player, world } }, { item: wanted, face: side = 'up', ...against }, signal) => {
    await player.equip(wanted, 'mainhand', { signal })
    const where = await player.place(at(against), { face: FACES[side], signal })
    return `${world.blockAt(where)?.name} is at ${place(where)}`
  }),
  quick('click_block', 'Clicks a block with what is in the hand: a door, a lever, a bed, or a field with seeds. For a chest or a furnace there are chest and smelt.', { ...cellOf, face }, async ({ client }, { face: side = 'up', ...block }, { signal }) => {
    const { player, world, state } = client, before = world.blockAt(at(block))
    player.clickBlock(at(block), FACES[side])
    await client.wait(10, { signal })
    const after = world.blockAt(at(block)), form = formText(client), opened = state.screen.window?.type
    // no tool here knows that screen, and nothing else works while it is open
    if (opened) client.pointer.leave()
    return [before && after && kindText(before) !== kindText(after) ? `It is now ${kindText(after)}` : `Clicked ${after ? kindText(after) : 'it'}`, ...opened ? [`It opened the screen ${opened}, which was closed again`] : [], ...form ? [form] : []].join('\n')
  }),
  action('chest', 'Opens a chest, barrel or the like within reach, puts into it, then takes out of it, and says what is in it', {
    ...cellOf,
    put: z.array(z.object({ item, count: z.int().min(1).optional().describe('Default: all') })).optional(),
    take: z.array(z.object({ item, count: z.int().min(1).optional().describe('Default: all') })).optional()
  }, async ({ client }, { put = [], take = [], ...where }, signal) => {
    const screen = await client.openBlock(at(where), 'container', { signal }), done: string[] = []
    try {
      for (const { item: wanted, count } of put) done.push(`Put ${await screen.deposit(wanted, count, { signal })} ${wanted}`)
      for (const { item: wanted, count } of take) done.push(`Took ${await screen.withdraw(wanted, count, { signal })} ${wanted}`)
      return [...done, `In it: ${screen.items().map(({ item: one }) => itemText(one)).join(', ') || 'nothing'}`].join('\n')
    } finally { await screen.close() }
  })
]
