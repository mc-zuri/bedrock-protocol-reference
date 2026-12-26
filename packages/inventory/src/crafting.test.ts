import assert from 'node:assert/strict'
import { test } from 'node:test'
import { craft, recipesFor, takeCreative } from './crafting.ts'
import { CURSOR, own } from './inventory.ts'
import { createState } from './state.ts'
import { playing, recipe, settled } from '../test/fake.ts'

const STICK = recipe(5, 'crafting_table', [{ type: 'tag', tag: 'minecraft:planks', count: 1 }, { type: 'empty', count: 0 }, { type: 'tag', tag: 'minecraft:planks', count: 1 }, { type: 'empty', count: 0 }], [{ name: 'stick', count: 4 }], { width: 2, height: 2, kind: 'shaped' })
const CAKE = recipe(6, 'crafting_table', ['milk_bucket', 'sugar', 'egg', 'wheat', 'wheat'], [{ name: 'cake', count: 1 }, { name: 'bucket', count: 1 }])

test('recipesFor: of one station, the client\'s choice first', () => {
  const recipes = [{ ...STICK, id: 1, priority: 2 }, { ...STICK, id: 2, priority: 1 }, { ...STICK, id: 3, station: 'other' }, CAKE, { ...STICK, id: 9, results: [] }]
  assert.deepEqual(recipesFor(createState({ recipes }), 'minecraft:stick').map(r => r.id), [2, 1])
  assert.deepEqual(recipesFor(createState({ recipes }), 'stick', 'other').map(r => r.id), [3])
})

test('from the recipe book: one request', async () => {
  const { client, sent, at } = playing('inventory', [[own(0), { name: 'planks', count: 5 }]], { recipes: [STICK], more: ['stick'] })
  await craft(client, 'stick', { times: 2 })
  assert.deepEqual([at(own(0)), client.inventory.count('stick')], ['1 planks', 8])
  assert.deepEqual(sent(), [['craft_recipe_auto', 'results_deprecated', 'consume', 'consume', 'place']])
})

test('in the grid: fills it from several stacks, then crafts once or for each time', async () => {
  for (const [version, crafts] of [['1.21.42', 1], ['1.20.10', 2]] as const) {
    const { client, sent } = playing('inventory', [[own(0), { name: 'planks', count: 1 }], [own(1), { name: 'planks', count: 4 }]], { version, recipes: [STICK] })
    await craft(client, STICK, { grid: true, times: 2 })
    assert.equal(client.inventory.count('stick'), 8)
    assert.equal(sent().filter(actions => actions.includes('craft_recipe')).length, crafts)
  }
})

test('the size of the grid', async () => {
  const items: Parameters<typeof playing>[1] = [[own(0), { name: 'milk_bucket', count: 1 }], [own(1), { name: 'sugar', count: 1 }], [own(2), { name: 'egg', count: 1 }], [own(3), { name: 'wheat', count: 2 }]]
  const wide = { ...STICK, ingredients: STICK.ingredients.slice(0, 3), width: 3, height: 1 }
  await assert.rejects(craft(playing('inventory', items, { recipes: [CAKE] }).client, 'cake', { grid: true }), /cake needs a crafting table/)
  await assert.rejects(craft(playing('inventory', [[own(0), { name: 'planks', count: 2 }]]).client, wide, { grid: true }), /stick needs a crafting table/)
  const table = playing('workbench', items, { recipes: [CAKE], more: ['cake', 'bucket'] })
  await craft(table.client, 'cake', { grid: true })
  assert.deepEqual([table.client.inventory.count('cake'), table.client.inventory.count('bucket')], [1, 1])
})

test('what is missing', async () => {
  const { client } = playing('inventory', [[own(0), { name: 'planks', count: 1 }]], { recipes: [STICK] })
  await assert.rejects(craft(client, 'stick'), /The ingredients for stick are missing/)
  await assert.rejects(craft(client, STICK), /The ingredients for stick are missing/)
  await assert.rejects(craft(client, 'cake'), /no recipe for cake/)
})

test('what the server takes away while the grid is filled', async () => {
  const { client, connection } = playing('inventory', [[own(0), { name: 'planks', count: 1 }], [own(1), { name: 'planks', count: 1 }]], { recipes: [STICK] })
  connection.accepts = false
  const failed = assert.rejects(craft(client, 'stick', { grid: true }), /The ingredients for stick are missing/)
  await settled()
  connection.receive('inventory_content', { window_id: 'inventory', input: [] })
  connection.answer(-1, [['crafting_input', 28, 1, 5]])
  await failed
})

test('takeCreative: into an empty slot or where it is asked for', async () => {
  const { client, state, at } = playing('inventory', [], { more: ['cake'] })
  state.creative = [{ id: 12, item: { name: 'cake', count: 1, metadata: 0, stackId: 0 } }]
  await takeCreative(client, 'minecraft:cake')
  await takeCreative(client, 'cake', 5, CURSOR)
  assert.deepEqual([at(own(0)), at(CURSOR)], ['1 cake', '5 cake'])
  await assert.rejects(takeCreative(client, 'stick'), /no stick/)
})
