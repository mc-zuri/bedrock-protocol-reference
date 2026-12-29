// What the player has, makes and uses.
import { z } from 'zod'
import { ActionError, type Vec3 } from '../../../src/index.ts'
import { action, asks, cellOf, item, quick, type Tool } from '../tool.ts'
import { itemText, planText } from '../words.ts'

/** So far a block can be clicked. */
const REACH = 5
const FURNACE = /^(lit_)?(furnace|blast_furnace|smoker)$/
const count = z.int().min(1).optional()
const slot = z.enum(['mainhand', 'offhand', 'head', 'chest', 'legs', 'feet']).optional().describe('Default: mainhand')

export const items: Tool[] = [
  asks('inventory', 'All that the player has', {}, ({ client: { inventory, player } }) => [
    ...Object.entries(player.equipment).flatMap(([where, one]) => where !== 'mainhand' && one ? [`${where}: ${itemText(one)}`] : []),
    ...inventory.items().map(({ item: one, place: { container, slot: number } }) => `${container} ${number}: ${itemText(one)}${one === player.equipment.mainhand ? ', in the hand' : ''}`)
  ].join('\n') || 'Nothing'),
  action('equip', 'Takes an item into a hand, or wears it', { item, slot }, async ({ client: { player } }, { item: wanted, slot: to = 'mainhand' }, signal) => { await player.equip(wanted, to, { signal }); return `${wanted} is in ${to}` }),
  action('unequip', 'Puts what is in a hand, or worn, into the inventory', { slot }, async ({ client: { player } }, { slot: from = 'mainhand' }, signal) => {
    const stack = await player.unequip(from, { signal })
    return stack ? `${itemText(stack.item)} is in the inventory` : 'Nothing was there'
  }),
  action('equip_best_tool', 'Takes the best tool for a block into the hand', cellOf, async ({ client: { player } }, { x, y, z: along }, signal) => { const tool = await player.equipBestTool({ x, y, z: along }, { signal }); return tool ? `Holds ${itemText(tool)}` : 'Its hand is empty' }),
  action('toss', 'Throws items away, to where the player looks', { item, count: count.describe('Default: all') }, async ({ client: { player } }, { item: wanted, count: some }, signal) => { await player.toss(wanted, some, { signal }); return 'Thrown away' }),
  action('eat', 'Eats or drinks an item', { item }, async ({ client: { player } }, { item: wanted }, signal) => {
    await player.equip(wanted, 'mainhand', { signal })
    await player.consume({ signal })
    return `Food is ${player.food} of 20`
  }),
  quick('eat_when_hungry', 'From now on the player eats by itself when it is hungry and does nothing else, or no longer', { on: z.boolean() }, (played, { on }) => {
    played.stopEating?.()
    played.stopEating = on ? played.client.player.eatWhenHungry() : undefined
    return on ? 'It eats by itself' : 'It does not eat by itself'
  }),
  asks('plan_craft', 'What crafting an item takes, step by step, and what is missing', { item, count }, ({ client: { recipes } }, { item: wanted, count: some = 1 }) => planText(recipes.plan(wanted, some))),
  action('craft', 'Crafts an item and all that it takes before. What needs a crafting table needs one within reach.', { item, count }, async ({ client: { player } }, { item: wanted, count: some = 1 }, signal) => `Made ${await player.craft(wanted, some, { signal })} ${wanted}`),
  action('smelt', 'Smelts or cooks items in the nearest furnace, blast furnace or smoker within reach: 10 seconds each, or 5', { item: item.describe('What goes in, as raw_iron'), count, fuel: z.string().optional().describe('As coal; not needed while the furnace burns') }, async ({ client }, { item: wanted, count: some = 1, fuel }, signal) => {
    const furnace = client.world.findBlock(FURNACE, { distance: REACH })
    if (!furnace) throw new ActionError('not_possible', 'No furnace is within reach')
    const screen = await client.openBlock(furnace.position, 'furnace', { signal })
    try { return `Got ${itemText((await screen.smelt({ item: wanted, fuel, count: some, signal })).item)}` } finally { await screen.close() }
  }),
  action('use_item', 'Uses the item in the hand in the air: throws it, or holds it for so long and lets go, as a bow', { seconds: z.number().min(0).max(10).optional().describe('Default: only a click') }, async ({ client, client: { player } }, { seconds = 0 }, signal) => {
    player.useItem()
    if (seconds) {
      await client.wait(Math.round(seconds * 20), { signal })
      player.releaseItem()
    }
    await client.wait(5, { signal })
    return 'Used'
  }),
  action('fish', 'Fishes with the rod in the hand, until something bites. The player has to look at water.', {}, async ({ client: { player } }, _, signal) => { const caught = await player.fish({ signal }); return caught ? `Caught ${itemText(caught)}` : 'It got away' }),
  action('mend_elytras', 'Repairs the elytras with Mending that the player has: with its bottles o\' enchanting or those in a chest within reach, or in a farm for experience', {
    chestX: z.int().optional(), chestY: z.int().optional(), chestZ: z.int().optional(), farm: z.boolean().optional().describe('Waits for the experience of the farm that the player stands in')
  }, async ({ client: { player } }, { chestX: x, chestY: y, chestZ: along, farm }, signal) => {
    const chest: Vec3 | undefined = x === undefined || y === undefined || along === undefined ? undefined : { x, y, z: along }, { mended, damaged } = await player.mendElytras({ chest, farm, signal })
    return `${mended} of durability came back${damaged ? `; ${damaged} are still damaged` : ''}`
  })
]
