import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cellAt, ANVIL, CARTOGRAPHY, GRINDSTONE, LOOM, SMITHING, STONECUTTER } from '../actions/slots.ts'
import type { PlayerSlot } from '../protocol/enums.ts'
import type { ItemLike } from '../protocol/items.ts'
import { CURSOR, own, type Place } from '../state/inventory.ts'
import { playing, recipe } from '../../test/support/fake.ts'

const DRAG = '1.26.60'
const chest = (slot: number): Place => ({ container: 'container', slot })
const sticks = (count: number): ItemLike => ({ name: 'stick', count })
const cells = (names: Record<number, ItemLike>): Array<[Place, ItemLike]> => Object.entries(names).map(([slot, item]) => [cellAt(Number(slot)), item])
type Playing = ReturnType<typeof playing>
/** The names of the packets, with what a drag and a choice say. */
const said = ({ connection }: Playing) => connection.sent.map(({ name, params }) => 'state' in params ? `drag ${String(params.state)}` : 'recipe_index' in params ? `choose ${String(params.recipe_index)}` : name)
  .filter(name => !/player_auth_input|mob_equipment|interact/.test(name))

test('from 1.26.60 the client says when a click puts something down, and in the next tick that the button is up', async () => {
  const game = playing('container', [[own(0), sticks(5)]], { version: DRAG }), { client, clock, at } = game
  client.pointer.click(own(0))
  assert.deepEqual([said(game), at(CURSOR)], [['item_stack_request'], '5 stick'])
  client.pointer.click(chest(0))
  assert.deepEqual([said(game).slice(1), at(chest(0))], [['drag start', 'item_stack_request'], '5 stick'])
  await clock.tick()
  assert.equal(said(game).at(-1), 'drag stop')
  const old = playing('container', [[CURSOR, sticks(5)]])
  old.client.pointer.click(chest(0))
  old.client.pointer.release()
  assert.deepEqual(said(old), ['item_stack_request'])
})

test('the right button puts one in every slot that it goes over, once', () => {
  const { client: { pointer }, at, sent } = playing('container', [[CURSOR, sticks(5)], [chest(2), { name: 'diamond', count: 1 }]])
  pointer.press(chest(0), 'right')
  for (const slot of [1, 1, 0, 2]) pointer.over(chest(slot))
  pointer.release()
  pointer.over(chest(3))
  assert.deepEqual([sent().length, [0, 1, 2, 3].map(slot => at(chest(slot))), at(CURSOR)], [2, ['1 stick', '1 stick', '1 diamond', undefined], '3 stick'])
})

test('the left button shares the stack among the slots, on top of what they had', () => {
  const { client: { pointer }, connection, at } = playing('container', [[CURSOR, sticks(10)], [chest(2), sticks(7)]])
  const shares = () => [...[0, 1, 2, 3].map(slot => at(chest(slot))), at(CURSOR)]
  pointer.press(chest(0))
  assert.deepEqual(shares(), ['10 stick', undefined, '7 stick', undefined, undefined])
  pointer.over(chest(1))
  assert.deepEqual(shares(), ['5 stick', '5 stick', '7 stick', undefined, undefined])
  pointer.over(chest(2))
  assert.deepEqual(shares(), ['3 stick', '3 stick', '10 stick', undefined, '1 stick'])
  pointer.over(chest(3))
  assert.deepEqual(shares(), ['2 stick', '2 stick', '9 stick', '2 stick', '2 stick'])
  assert.equal(connection.names().filter(name => name === 'item_stack_request').length, 4)
})

test('what the server has refused is shared with the next slot', () => {
  const { client: { pointer }, connection, at } = playing('container', [[CURSOR, sticks(10)]])
  connection.accepts = false
  pointer.press(chest(0))
  connection.answer(-1, [], 49)
  assert.deepEqual([at(CURSOR), at(chest(0))], ['10 stick', undefined])
  pointer.over(chest(1))
  assert.deepEqual([at(CURSOR), at(chest(0)), at(chest(1))], [undefined, undefined, '10 stick'])
})

test('a click on something else swaps, and does not spread', () => {
  const { client: { pointer }, at, sent } = playing('container', [[CURSOR, sticks(5)], [chest(0), { name: 'diamond', count: 1 }]])
  pointer.press(chest(0))
  pointer.over(chest(1))
  assert.deepEqual([sent(), at(CURSOR), at(chest(0)), at(chest(1))], [[['swap']], '1 diamond', '5 stick', undefined])
})

test('gather takes the same items from all slots until the stack is full', () => {
  const { client: { pointer }, at, connection } = playing('container', [[CURSOR, sticks(1)], [own(0), sticks(40)], [own(1), { name: 'diamond', count: 1 }], [chest(0), sticks(30)], [chest(1), sticks(5)]])
  pointer.gather()
  assert.deepEqual([at(CURSOR), at(own(0)), at(own(1)), at(chest(0)), at(chest(1))], ['64 stick', undefined, '1 diamond', '7 stick', '5 stick'])
  assert.deepEqual(connection.names(), ['item_stack_request'])
  const empty = playing('container', [[own(0), sticks(1)]])
  empty.client.pointer.gather()
  empty.client.pointer.drop()
  assert.deepEqual(empty.connection.sent, [])
})

test('drop throws one or all beside the screen; shiftClick sends a stack home', () => {
  const game = playing('container', [[CURSOR, sticks(5)], [chest(0), { name: 'diamond', count: 3 }]]), { client: { pointer }, at } = game
  pointer.drop('right')
  assert.equal(at(CURSOR), '4 stick')
  pointer.drop()
  assert.deepEqual([at(CURSOR), said(game)], [undefined, ['animate', 'item_stack_request', 'animate', 'item_stack_request']])
  pointer.shiftClick(chest(0))
  assert.deepEqual([at(chest(0)), at(own(0))], [undefined, '3 diamond'])
})

test('open: a barrel and a shulker box have slots of their own name', () => {
  const { client, state } = playing('container', []), { pointer } = client
  assert.equal(pointer.open(3).container, 'container')
  state.screen.window = { ...state.screen.window!, position: { x: 0, y: 0, z: 0 } }
  const names = [undefined, 'chest', 'barrel[facing_direction=1]', 'undyed_shulker_box'].map(block => { client.world.blockAt = () => block; return pointer.open(3) })
  assert.deepEqual(names, ['container', 'container', 'barrel', 'shulker'].map(container => ({ container, slot: 3 })))
})

test('the stonecutter: the client says its choice from 1.26.60, and starts again with another item', () => {
  const recipes = [recipe(1, 'stonecutter', ['planks'], [sticks(1)]), recipe(2, 'stonecutter', ['planks'], [{ name: 'diamond', count: 2 }])]
  const game = playing('stonecutter', [[CURSOR, { name: 'planks', count: 5 }]], { version: DRAG, recipes, more: ['diamond'] }), { client: { pointer }, state, at } = game
  pointer.takeResult()
  assert.deepEqual(said(game), [])
  pointer.press(STONECUTTER.input)
  pointer.release()
  assert.deepEqual(said(game), ['drag start', 'choose 0', 'choose 0', 'item_stack_request', 'drag stop'])
  pointer.choose(1)
  assert.deepEqual([said(game).at(-1), state.screen.chosen], ['choose 1', 1])
  pointer.takeResult()
  assert.deepEqual([at(CURSOR), at(STONECUTTER.input)], ['2 diamond', '4 planks'])
  pointer.takeResult(true)
  assert.deepEqual([at(own(0)), at(STONECUTTER.input)], ['8 diamond', undefined])
})

test('older clients do not say the choice, and cut one by one', () => {
  const recipes = [recipe(1, 'stonecutter', ['planks'], [sticks(1)])]
  const game = playing('stonecutter', [[STONECUTTER.input, { name: 'planks', count: 3 }]], { version: '1.20.80', recipes, more: ['stick'] }), { client: { pointer }, connection, at, sent } = game
  pointer.choose(0)
  pointer.takeResult(true)
  assert.deepEqual([at(own(0)), sent().length, connection.names()], ['3 stick', 3, ['item_stack_request']])
  pointer.takeResult(true)
  assert.equal(sent().length, 3)
})

test('takeResult: the loom, the map, the grindstone, the smithing table, and a screen without a result', () => {
  const loom = playing('loom', [[LOOM.input, { name: 'banner', count: 1 }], [LOOM.dye, { name: 'red_dye', count: 1 }]])
  loom.client.pointer.takeResult()
  assert.deepEqual(loom.sent(), [])
  loom.client.pointer.choose(0)
  loom.client.pointer.takeResult()
  assert.equal(loom.at(CURSOR), '1 banner')
  const map = playing('cartography', [[CARTOGRAPHY.input, { name: 'paper', count: 1 }]], { recipes: [recipe(1, 'cartography_table', ['paper'], [{ name: 'empty_map', count: 1 }])] })
  assert.equal(grab(map), 1)
  assert.equal(grab(playing('grindstone', [[GRINDSTONE.input, { name: 'iron_sword', count: 1 }]])), 1)
  const smith = [recipe(1, 'smithing_table', ['stick', 'iron_sword', 'diamond'], [{ name: 'planks', count: 1 }], { kind: 'smithing_transform' })]
  assert.equal(grab(playing('smithing_table', [[SMITHING.template, sticks(1)], [SMITHING.input, { name: 'iron_sword', count: 1 }], [SMITHING.material, { name: 'diamond', count: 1 }]], { recipes: smith })), 1)
  assert.throws(() => playing('beacon', []).client.pointer.takeResult(), /The screen beacon has no result to take/)
})

/** How many requests taking the result makes. */
function grab ({ client, sent }: Playing): number { client.pointer.takeResult(); return sent().length }

test('the anvil: until 1.26.30 the client says how it wears, and until 1.19.50 it takes the result on the cursor', () => {
  const take = (version: string) => {
    const game = playing('anvil', [[ANVIL.input, { name: 'iron_sword', count: 1 }]], { version }), { client, state } = game
    state.screen.window = { ...state.screen.window!, position: { x: 1, y: 2, z: 3 } }
    state.screen.typed = 'New'
    client.pointer.takeResult()
    return [said(game), game.at(CURSOR), game.at(own(0))]
  }
  assert.deepEqual([take(DRAG), take('1.21.42'), take('1.19.40')], [
    [['item_stack_request'], undefined, '1 iron_sword'],
    [['anvil_damage', 'item_stack_request'], undefined, '1 iron_sword'],
    [['anvil_damage', 'item_stack_request'], '1 iron_sword', undefined]
  ])
})

const STICKS = recipe(1, 'crafting_table', ['planks', 'planks'], [sticks(4)], { width: 1, height: 2 })

test('the grid: a click makes one onto the cursor, with shift a stack with each request until it is used up', () => {
  const planks = (count: number) => cells({ 28: { name: 'planks', count }, 30: { name: 'planks', count } })
  const { client: { pointer }, at, sent } = playing(undefined, planks(20), { recipes: [STICKS], more: ['stick'] })
  pointer.takeResult()
  assert.deepEqual([at(CURSOR), at(cellAt(28))], ['4 stick', '19 planks'])
  pointer.takeResult(true)
  assert.deepEqual([at(own(0)), at(own(1)), at(cellAt(28)), sent().length], ['64 stick', '12 stick', undefined, 3])
  pointer.takeResult()
  assert.equal(sent().length, 3)
  const old = playing('workbench', cells({ 32: { name: 'planks', count: 2 }, 35: { name: 'planks', count: 2 } }), { version: '1.20.80', recipes: [STICKS], more: ['stick'] })
  old.client.pointer.takeResult(true)
  assert.deepEqual([old.at(own(0)), old.sent().length], ['8 stick', 2])
})

test('with shift the client goes on with the recipe that only the game knows', () => {
  const recipes = [recipe(1, 'crafting_table', ['paper'], [{ name: 'firework_rocket', count: 3 }]), recipe(9, 'crafting_table', [], [], { name: '00000000-0000-0000-0200-000000000000', kind: 'multi' })]
  const { client: { pointer }, connection } = playing(undefined, cells({ 28: { name: 'paper', count: 30 } }), { recipes, more: ['firework_rocket'] })
  pointer.takeResult(true)
  const ids = connection.requests().map(({ actions: [first] }) => first && 'recipe_network_id' in first && first.recipe_network_id)
  assert.deepEqual(ids, [1, 9])
})

test('the recipe book: craft makes them from the player\'s slots, as many as there are ingredients for', () => {
  const { client: { pointer }, at, sent } = playing(undefined, [[own(0), { name: 'planks', count: 7 }]], { recipes: [STICKS], more: ['stick', 'iron_sword'] })
  pointer.craft(STICKS)
  assert.deepEqual([at(own(0)), at(own(1))], ['5 planks', '4 stick'])
  pointer.craft(STICKS, { all: true })
  assert.deepEqual([at(own(0)), at(own(1))], ['1 planks', '12 stick'])
  pointer.craft(STICKS)
  pointer.select(STICKS)
  pointer.craft(recipe(5, 'crafting_table', ['iron_sword'], [{ name: 'diamond', count: 1 }]))
  pointer.craft(recipe(6, 'crafting_table', ['iron_sword'], []), { all: true })
  assert.equal(sent().length, 2)
})

test('the recipe book: select fills the grid, and with take it takes the result', () => {
  const game = () => playing(undefined, [[own(0), { name: 'planks', count: 7 }]], { recipes: [STICKS], more: ['stick'] })
  const one = game(), all = game(), taken = game()
  one.client.pointer.select(STICKS)
  assert.deepEqual([one.at(cellAt(28)), one.at(cellAt(30)), one.at(own(0)), one.at(CURSOR)], ['1 planks', '1 planks', '5 planks', undefined])
  all.client.pointer.select(STICKS, { all: true })
  assert.deepEqual([all.at(cellAt(28)), all.at(cellAt(30)), all.at(own(0))], ['3 planks', '3 planks', '1 planks'])
  taken.client.pointer.select(STICKS, { take: true })
  assert.deepEqual([taken.at(cellAt(28)), taken.at(own(0)), taken.at(CURSOR), taken.sent().length], [undefined, '5 planks', '4 stick', 3])
  // it does not fit the grid of the inventory
  const wide = recipe(3, 'crafting_table', ['planks', 'planks', 'planks'], [{ name: 'diamond', count: 1 }], { width: 3, height: 1 }), small = game()
  small.client.pointer.select(wide)
  assert.deepEqual(small.sent(), [])
})

test('of the recipes for the same item the book takes one that the player can make', () => {
  const other = recipe(2, 'crafting_table', ['diamond'], [sticks(4)])
  const { client: { pointer }, at } = playing(undefined, [[own(0), { name: 'diamond', count: 1 }]], { recipes: [STICKS, other], more: ['stick', 'planks'] })
  pointer.craft(STICKS)
  assert.deepEqual([at(own(0))], ['4 stick'])
})

test('leave puts back what the screen has lent, drops what has no room, and closes in the next tick', async () => {
  const game = playing('workbench', [[CURSOR, sticks(5)], ...cells({ 32: { name: 'diamond', count: 1 } })]), { client: { pointer }, clock, at, state } = game
  pointer.leave()
  assert.deepEqual([at(CURSOR), at(cellAt(32)), at(own(0)), at(own(1)), said(game)], [undefined, undefined, '5 stick', '1 diamond', ['item_stack_request']])
  await clock.tick()
  assert.deepEqual([said(game).at(-1), state.screen.window], ['container_close', undefined])
  await clock.tick()
  assert.equal(said(game).filter(name => name === 'container_close').length, 1)
  const full = playing(undefined, [[CURSOR, sticks(5)], ...Array.from({ length: 36 }, (_, slot): [Place, ItemLike] => [own(slot as PlayerSlot), { name: 'diamond', count: 64 }])])
  full.client.pointer.leave()
  await full.clock.tick()
  assert.deepEqual([full.sent(), said(full)], [[['drop']], ['item_stack_request']])
})
