import assert from 'node:assert/strict'
import { test } from 'node:test'
import { settled } from '../client/clock.ts'
import { MissingItemsError } from '../state/craft-plan.ts'
import { CURSOR, own } from '../state/inventory.ts'
import { playing, recipe } from '../../test/support/fake.ts'

const PLANK = { type: 'tag', tag: 'minecraft:planks', count: 1 } as const, NONE = { type: 'empty', count: 0 } as const
const PLANKS = recipe(4, 'crafting_table', [{ type: 'tag', tag: 'minecraft:logs', count: 1 }], [{ name: 'planks', count: 4 }])
const STICK = recipe(5, 'crafting_table', [PLANK, NONE, PLANK, NONE], [{ name: 'stick', count: 4 }], { width: 2, height: 2, kind: 'shaped' })
const CAKE = recipe(6, 'crafting_table', ['milk_bucket', 'sugar', 'egg', 'wheat', 'wheat'], [{ name: 'cake', count: 1 }, { name: 'bucket', count: 1 }])

test('from the recipe book: at least so many, in one request', async () => {
  const { client, sent, at } = playing('inventory', [[own(0), { name: 'planks', count: 5 }]], { recipes: [STICK], more: ['stick'] })
  assert.equal(await client.screen('inventory').craft('stick', 5), 8)
  assert.deepEqual([at(own(0)), client.inventory.count('stick')], ['1 planks', 8])
  assert.deepEqual(sent(), [['craft_recipe_auto', 'results_deprecated', 'consume', 'consume', 'place']])
})

test('first what it takes, in a request of its own', async () => {
  for (const grid of [false, true]) {
    const { client, sent } = playing('inventory', [[own(0), { name: 'log', count: 2 }]], { recipes: [STICK, PLANKS], more: ['stick', 'planks'] })
    assert.equal(await client.screen('inventory').craft('stick', 1, { grid }), 4)
    assert.deepEqual([client.inventory.count('stick'), client.inventory.count('planks'), client.inventory.count('log')], [4, 2, 1])
    assert.deepEqual(sent().map(([type]) => type), grid ? ['place', 'craft_recipe', 'place', 'place', 'craft_recipe'] : ['craft_recipe_auto', 'craft_recipe_auto'])
  }
})

test('two kinds for one ingredient: a request for each', async () => {
  const { client, sent } = playing('inventory', [[own(0), { name: 'planks', count: 3 }], [own(1), { name: 'birch_planks', count: 1 }]], { recipes: [STICK], more: ['stick'] })
  assert.equal(await client.screen('inventory').craft(STICK, 8), 8)
  assert.deepEqual([sent().length, client.inventory.items(/planks/)], [2, []])
})

test('in the grid: fills it from several stacks, then crafts once or for each time', async () => {
  for (const [version, crafts] of [['1.21.42', 1], ['1.20.10', 2]] as const) {
    const { client, sent } = playing('inventory', [[own(0), { name: 'planks', count: 1 }], [own(1), { name: 'planks', count: 4 }]], { version, recipes: [STICK] })
    await client.screen('inventory').craft(STICK, 8, { grid: true })
    assert.equal(client.inventory.count('stick'), 8)
    assert.equal(sent().filter(actions => actions.includes('craft_recipe')).length, crafts)
  }
})

test('in the grid: no more at once than its cells have room for', async () => {
  const swords = recipe(7, 'crafting_table', ['iron_sword'], [{ name: 'stick', count: 1 }])
  const { client, sent } = playing('inventory', [[own(0), { name: 'iron_sword', count: 1 }], [own(1), { name: 'iron_sword', count: 1 }]], { recipes: [swords] })
  await client.screen('inventory').craft('stick', 2, { grid: true })
  assert.deepEqual([client.inventory.count('stick'), sent().map(([type]) => type)], [2, ['place', 'craft_recipe', 'place', 'craft_recipe']])
})

test('the size of the grid', async () => {
  const items: Parameters<typeof playing>[1] = [[own(0), { name: 'milk_bucket', count: 1 }], [own(1), { name: 'sugar', count: 1 }], [own(2), { name: 'egg', count: 1 }], [own(3), { name: 'wheat', count: 2 }]]
  const { client, sent } = playing('inventory', items, { recipes: [CAKE] })
  await assert.rejects(client.screen('inventory').craft('cake'), { code: 'not_possible', message: 'cake needs a crafting table' })
  assert.deepEqual(sent(), [])
  const table = playing('workbench', items, { recipes: [CAKE], more: ['cake', 'bucket'] })
  await table.client.screen('crafting_table').craft('cake', 1, { grid: true })
  assert.deepEqual([table.client.inventory.count('cake'), table.client.inventory.count('bucket')], [1, 1])
})

test('what is missing', async () => {
  const { client, sent } = playing('inventory', [[own(0), { name: 'planks', count: 1 }]], { recipes: [STICK], more: ['oak_planks'] })
  await assert.rejects(client.screen('inventory').craft('stick', 3), (error: unknown) => {
    assert.ok(error instanceof MissingItemsError)
    assert.deepEqual([error.code, error.message], ['not_possible', 'Missing for 3 stick: 1 planks'])
    assert.ok(error.missing[0]?.items.includes('oak_planks'))
    return true
  })
  await assert.rejects(client.screen('inventory').craft('cake'), /no recipe for cake/)
  assert.deepEqual(sent(), [])
})

test('what the server takes away while the grid is filled', async () => {
  const { client, connection } = playing('inventory', [[own(0), { name: 'planks', count: 1 }], [own(1), { name: 'planks', count: 1 }]], { recipes: [STICK] })
  connection.accepts = false
  const failed = assert.rejects(client.screen('inventory').craft('stick', 1, { grid: true }), { code: 'not_possible' })
  await settled()
  connection.receive('inventory_content', { window_id: 'inventory', input: [] })
  connection.answer(-1, [['crafting_input', 28, 1, 5]])
  await failed
})

test('by hand: cells, what they make, and taking it', async () => {
  const column = { ...STICK, ingredients: [PLANK, PLANK], width: 1 }
  const { client, at } = playing('inventory', [[own(0), { name: 'planks', count: 9 }]], { recipes: [column], more: ['stick'] }), screen = client.screen('inventory')
  await assert.rejects(screen.takeResult(), /makes nothing/)
  assert.deepEqual([await screen.putCell('planks', 0, 2), await screen.putCell('planks', 2, 3), await screen.putCell('planks', 3)], [2, 3, 1])
  assert.equal((() => screen.recipe)(), undefined)
  assert.equal((await screen.takeCell(3)).item.count, 1)
  assert.deepEqual([screen.recipe?.name, screen.grid.map(item => item?.count)], ['stick', [2, undefined, 3, undefined]])
  const { place, item } = await screen.takeResult({ times: 2 })
  assert.deepEqual([at(place), item.count, screen.grid.map(cell => cell?.count)], ['8 stick', 8, [undefined, undefined, 1, undefined]])
  assert.throws(() => screen.putCell('planks', 4), /the cells 0 to 3, not 4/)
})

test('takeCreative: into an empty slot or where it is asked for', async () => {
  const { client, state, at } = playing('inventory', [], { more: ['cake'] })
  state.globals.creative = [{ id: 12, item: { name: 'cake', count: 1, metadata: 0, stackId: 0 } }]
  await client.screen('inventory').takeCreative('minecraft:cake')
  await client.screen('inventory').takeCreative('cake', 5, CURSOR)
  assert.deepEqual([at(own(0)), at(CURSOR)], ['1 cake', '5 cake'])
  await assert.rejects(client.screen('inventory').takeCreative('stick'), /no stick/)
})
