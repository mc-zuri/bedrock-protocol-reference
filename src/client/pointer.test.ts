import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cellAt, ANVIL, CARTOGRAPHY, GRINDSTONE, LOOM, SMITHING, STONECUTTER, TRADE } from '../actions/slots.ts'
import { draftOf } from '../actions/index.ts'
import type { PlayerSlot } from '../protocol/enums.ts'
import type { ItemLike } from '../protocol/items.ts'
import { compound, compounds, int, root, short, string } from '../protocol/nbt.ts'
import type { NBT, Tag } from '../protocol/packets.ts'
import { CURSOR, own, type Place } from '../state/inventory.ts'
import { blockKey } from '../state/world.ts'
import { joined, playing, recipe, stack } from '../../test/support/fake.ts'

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

test('a drag over two slots in one frame goes in one packet', () => {
  const { client: { pointer, stacks }, at, connection } = playing('container', [[CURSOR, sticks(5)]])
  stacks.together(() => { pointer.press(chest(0), 'right'); pointer.over(chest(1)) })
  stacks.together(() => {})
  pointer.over(chest(2))
  const packets = connection.sent.flatMap(({ name, params }) => name === 'item_stack_request' ? [params.requests.length] : [])
  assert.deepEqual([packets, at(CURSOR)], [[2, 1], '2 stick'])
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

test('a click on something else swaps; when the left button goes on to another slot, that is undone and the stack goes there', () => {
  const swapped = (button: 'left' | 'right', ...over: number[]) => {
    const { client: { pointer }, at, sent } = playing('container', [[CURSOR, sticks(5)], [chest(0), { name: 'diamond', count: 1 }]])
    pointer.press(chest(0), button)
    for (const slot of over) pointer.over(chest(slot))
    return [sent().flat(2).join(), at(CURSOR), at(chest(0)), at(chest(1)), at(chest(2))]
  }
  assert.deepEqual(swapped('right', 1), ['swap', '1 diamond', '5 stick', undefined, undefined])
  assert.deepEqual(swapped('left', 0), ['swap', '1 diamond', '5 stick', undefined, undefined])
  assert.deepEqual(swapped('left', 1, 0).slice(1), [undefined, '1 diamond', '5 stick', undefined])
  assert.deepEqual(swapped('left', 1, 2).slice(1), ['1 stick', '1 diamond', '2 stick', '2 stick'])
})

test('the stack that a drag takes along goes on top of the same item', () => {
  const { client: { pointer }, at } = playing('container', [[CURSOR, sticks(5)], [chest(0), { name: 'diamond', count: 1 }], [chest(1), sticks(2)]])
  pointer.press(chest(0))
  pointer.over(chest(1))
  assert.deepEqual([at(CURSOR), at(chest(0)), at(chest(1))], [undefined, '1 diamond', '7 stick'])
})

test('the grid makes nothing that has no room: neither on the cursor nor in the slots', () => {
  const grid = cells({ 28: { name: 'planks', count: 2 }, 30: { name: 'planks', count: 2 } })
  const made = (items: Array<[Place, ItemLike]>, shift = false) => { const { client, sent } = playing('inventory', [...grid, ...items], { recipes: [STICKS] }); client.pointer.takeResult(shift); return sent().length }
  const full = (first: ItemLike) => Array.from({ length: 36 }, (_, slot): [Place, ItemLike] => [own(slot as PlayerSlot), slot ? { name: 'diamond', count: 64 } : first])
  assert.deepEqual([made([[CURSOR, sticks(60)]]), made([[CURSOR, sticks(61)]]), made([[CURSOR, { name: 'diamond', count: 1 }]])], [1, 0, 0])
  assert.deepEqual([made(full(sticks(1)), true) > 0, made(full(sticks(64)), true)], [true, 0])
})

test('what is not enough for the slots of a drag stays on the cursor', () => {
  const { client: { pointer }, at } = playing('container', [[CURSOR, sticks(1)]])
  pointer.press(chest(0))
  pointer.over(chest(1))
  assert.deepEqual([at(CURSOR), at(chest(0)), at(chest(1))], ['1 stick', undefined, undefined])
})

test('gather takes the same items from all slots until the stack is full', () => {
  const { client: { pointer }, at, connection } = playing('container', [[CURSOR, sticks(1)], [own(0), sticks(40)], [own(1), { name: 'diamond', count: 1 }], [chest(0), sticks(30)], [chest(1), sticks(5)], [own(20), sticks(3)]])
  pointer.gather()
  assert.deepEqual([at(CURSOR), at(own(0)), at(own(1)), at(chest(0)), at(chest(1))], ['64 stick', undefined, '1 diamond', '12 stick', undefined])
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

test('until 1.19.0 the arm swings a tick before the server is asked to drop', async () => {
  const game = playing('container', [[CURSOR, sticks(5)]], { version: '1.18.30' })
  game.client.pointer.drop()
  assert.deepEqual([said(game), game.at(CURSOR)], [['animate'], '5 stick'])
  await game.clock.tick()
  assert.deepEqual([said(game), game.at(CURSOR)], [['animate', 'item_stack_request'], undefined])
})

test('open: a barrel and a shulker box have slots of their own name', () => {
  const { client, state } = playing('container', []), { pointer } = client
  assert.equal(pointer.open(3).container, 'container')
  state.screen.window = { ...state.screen.window!, position: { x: 0, y: 0, z: 0 } }
  const names = [undefined, 'chest', 'barrel', 'undyed_shulker_box'].map(block => { client.world.blockAt = position => block === undefined ? undefined : { name: block, states: {}, position }; return pointer.open(3) })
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

test('the stonecutter starts again too with what the server puts in it, once more when it opens with that', () => {
  const { client, connection } = joined(DRAG), chosen = () => connection.sent.splice(0).filter(({ name }) => name === 'serverbound_stonecutter_set_recipe').length
  const open = (id: number) => { connection.receive('container_open', { window_id: id, window_type: 'stonecutter', coordinates: { x: 0, y: 0, z: 0 }, runtime_entity_id: -1n }) }
  const puts = (window: number | 'ui', slot: number, item: object) => { connection.receive('inventory_slot', { window_id: window, slot, item }) }
  open(2)
  client.step()
  const empty = chosen()
  puts('ui', 3, stack('stick', 1, 9))
  client.step()
  const put = chosen()
  puts('ui', 3, stack('stick', 2, 9))
  client.step()
  const more = chosen()
  open(3)
  puts(3, 0, stack('stick', 1, 9))
  client.step()
  assert.deepEqual([empty, put, more, chosen()], [0, 2, 0, 3])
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
  assert.equal(grab(playing('grindstone', [[GRINDSTONE.input, { ...sticks(1), nbt: root({ ench: compounds([{ id: short(9), lvl: short(1) }]) }) }]])), 1)
  // sticks neither wear out nor have an enchantment
  assert.deepEqual([[GRINDSTONE.input], [GRINDSTONE.additional], []].map(places => grab(playing('grindstone', places.map(place => [place, sticks(3)])))), [0, 0, 0])
  const smith = [recipe(1, 'smithing_table', ['stick', 'iron_sword', 'diamond'], [{ name: 'planks', count: 1 }], { kind: 'smithing_transform' })]
  assert.equal(grab(playing('smithing_table', [[SMITHING.template, sticks(1)], [SMITHING.input, { name: 'iron_sword', count: 1 }], [SMITHING.material, { name: 'diamond', count: 1 }]], { recipes: smith })), 1)
  // nothing comes of diamonds
  const stone = { name: 'diamond', count: 1 }
  assert.deepEqual([grab(playing('cartography', [[CARTOGRAPHY.input, stone]])), grab(playing('smithing_table', [[SMITHING.input, stone], [SMITHING.material, stone]]))], [0, 0])
  assert.throws(() => playing('beacon', []).client.pointer.takeResult(), /The screen beacon has no result to take/)
})

test('1.16.201 takes the levels for the anvil itself, but not for a book, and 1.17.0 does not say how it wears', () => {
  const sword: ItemLike = { name: 'iron_sword', count: 1, nbt: root({ Damage: int(200), RepairCost: int(1) }) }
  const take = (version: string, material?: ItemLike, typed?: string) => {
    const game = playing('anvil', [[ANVIL.input, sword], ...(material ? [[ANVIL.material, material] as [Place, ItemLike]] : [])], { version, more: ['iron_ingot'] }), { screen } = game.state
    Object.assign(screen, { typed, window: { ...screen.window!, position: { x: 1, y: 2, z: 3 } } })
    game.client.pointer.takeResult()
    return game.connection.sent.flatMap((packet): Array<number | string> => packet.name === 'entity_event' ? [-packet.params.data] : packet.name === 'anvil_damage' ? [packet.name] : [])
  }
  const book = { name: 'iron_sword', count: 1, nbt: root({ ench: compounds([]) }) }
  assert.deepEqual([take('1.16.201', { name: 'iron_ingot', count: 9 }), take('1.16.201', sword), take('1.16.201', undefined, 'New'), take('1.16.201', book), take('1.17.0')],
    [[5, 'anvil_damage'], [4, 'anvil_damage'], [2, 'anvil_damage'], ['anvil_damage'], []])
})

test('until 1.18.10 the server filters each name that is typed', () => {
  const type = (version: string) => { const game = playing('anvil', [], { version }); game.client.pointer.type('a'); game.client.pointer.type('ab'); return [said(game), game.state.screen.typed] }
  assert.deepEqual([type('1.18.11'), type('1.18.30')], [[['filter_text_packet', 'filter_text_packet'], 'ab'], [[], 'ab']])
})

test('until 1.18.0 the client says what gives experience', () => {
  const output: Place = { container: 'furnace_output', slot: 2 }, enchanted = { name: 'iron_sword', count: 1, nbt: root({ ench: compounds([{ id: short(9), lvl: short(1) }]) }) }
  const furnace = (version: string, does: 'press' | 'shiftClick') => { const game = playing('furnace', [[output, sticks(1)]], { version }); game.client.pointer[does](output); return said(game) }
  const grind = (version: string, item: ItemLike = enchanted) => { const game = playing('grindstone', [[GRINDSTONE.input, item]], { version }); game.client.pointer.takeResult(); return said(game) }
  const [with1, without] = [['spawn_experience_orb', 'item_stack_request'], ['item_stack_request']]
  assert.deepEqual([furnace('1.18.0', 'press'), furnace('1.18.0', 'shiftClick'), furnace('1.18.11', 'press')], [with1, with1, without])
  assert.deepEqual([grind('1.17.40'), grind('1.17.40', { name: 'iron_sword', count: 1 }), grind('1.18.0')], [with1, without, without])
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

test('the recipe that only the game knows takes no ink sac from 1.20.10, and makes no map from paper', () => {
  const ids = (from: string[], result: string, uuid: string, version: string) => {
    const window = from.length > 4 ? 'workbench' : undefined, first = window ? 32 : 28
    const recipes = [recipe(1, 'crafting_table', from, [{ name: result, count: 1 }]), recipe(9, 'crafting_table', [], [], { name: uuid, kind: 'multi' })]
    const { client: { pointer }, connection } = playing(window, cells(Object.fromEntries(from.map((name, i) => [first + i, { name, count: 2 }]))), { version, recipes, more: [result, 'ink_sac'] })
    pointer.takeResult(true)
    return connection.requests().flatMap(({ actions: [craft] }) => craft && 'recipe_network_id' in craft ? [craft.recipe_network_id] : [])
  }
  const star = '00000000-0000-0000-0200-000000000000', map = '4b43944b-9422-cdae-2793-2cbb99446786'
  assert.deepEqual([ids(['ink_sac'], 'firework_star', star, '1.20.0'), ids(['ink_sac'], 'firework_star', star, '1.20.80')], [[1, 9], [1, 1]])
  assert.deepEqual([ids(['paper'], 'empty_map', map, '1.20.80'), ids(Array<string>(9).fill('paper'), 'empty_map', map, '1.20.80')], [[1, 9], [1, 1]])
})

test('the recipe book: craft makes them from the player\'s slots, as many as there are ingredients for', () => {
  const { client: { pointer }, at, sent } = playing(undefined, [[own(0), { name: 'planks', count: 7 }]], { recipes: [STICKS], more: ['stick', 'iron_sword'] })
  pointer.craft(STICKS)
  assert.deepEqual([at(own(0)), at(own(1))], ['5 planks', '4 stick'])
  pointer.craft(STICKS, { all: true })
  assert.deepEqual([at(own(0)), at(own(1))], ['1 planks', '12 stick'])
  pointer.craft(STICKS)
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
  // chosen again, what it has put there goes back to its slots first, but not when some of it has been used
  one.client.pointer.select(STICKS, { all: true })
  assert.deepEqual([one.at(cellAt(28)), one.at(own(0)), one.sent().length], ['3 planks', '1 planks', 6])
  one.client.pointer.takeResult()
  one.client.pointer.select(STICKS)
  assert.deepEqual([one.at(cellAt(28)), one.at(cellAt(30)), one.at(own(0)), one.sent().length], ['3 planks', '2 planks', undefined, 8])
  // of two planks there is one: it goes into the grid, and nothing is made
  const short = playing(undefined, [[own(0), { name: 'planks', count: 1 }]], { recipes: [STICKS], more: ['stick'] })
  short.client.pointer.select(STICKS, { take: true, all: true })
  assert.deepEqual([short.at(cellAt(28)), short.at(cellAt(30)), short.at(CURSOR), short.sent().length], ['1 planks', undefined, undefined, 1])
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
  assert.deepEqual([full.sent(), said(full)], [[['drop']], ['animate', 'item_stack_request']])
})

test('gather starts where the first click was, goes on from the block to the inventory and the hotbar, and leaves full stacks to the end', () => {
  const order = (from: Place, items: Array<[Place, ItemLike]>) => {
    const { client: { pointer }, connection } = playing('container', [[CURSOR, sticks(1)], ...items])
    pointer.gather(from)
    return connection.requests().map(({ actions: [first] }) => { const { source } = first as { source: { slot_type: { container_id: string }, slot: number } }; return `${source.slot_type.container_id} ${source.slot}` })
  }
  const some: Array<[Place, ItemLike]> = [[own(4), sticks(2)], [own(12), sticks(2)], [chest(2), sticks(2)], [chest(20), sticks(2)]]
  assert.deepEqual(order(own(0), some), ['hotbar 4', 'container 20', 'container 2', 'inventory 12'])
  assert.deepEqual(order(chest(1), some), ['container 20', 'container 2', 'inventory 12', 'hotbar 4'])
  assert.deepEqual(order(own(9), [[own(12), sticks(64)], [own(4), sticks(2)]]), ['hotbar 4', 'inventory 12'])
})

test('a stack and a bundle: a click with the one on the other puts the stack in, and the right button takes the last out', () => {
  const bundle = (id: number): ItemLike => ({ name: 'bundle', count: 1, nbt: root({ bundle_id: int(id) }) }), inside = (slot: number, dynamicId = 7): Place => ({ container: 'dynamic', slot, dynamicId })
  const { client: { pointer }, connection, at } = playing('inventory', [[own(0), bundle(7)], [own(1), sticks(60)], [own(2), { name: 'diamond', count: 9 }], [own(3), bundle(8)]], { version: '1.26.70' })
  pointer.press(own(1))
  pointer.press(own(0))
  pointer.press(own(2))
  pointer.press(own(0))
  assert.deepEqual([at(inside(0)), at(inside(1)), at(CURSOR)], ['60 stick', '4 diamond', '5 diamond'])
  const sent = connection.sent.length
  pointer.press(own(0))
  assert.deepEqual([connection.sent.length, at(CURSOR)], [sent, '5 diamond'])
  pointer.press(own(5))
  pointer.release()
  pointer.press(own(0), 'right')
  assert.deepEqual([at(inside(1)), at(CURSOR)], [undefined, '4 diamond'])
  pointer.press(own(6))
  pointer.release()
  pointer.press(own(3), 'right')
  assert.equal(at(CURSOR), undefined)
  pointer.press(own(3))
  pointer.press(own(5))
  assert.deepEqual([at(CURSOR), at(inside(0, 8))], ['1 bundle', '5 diamond'])
})

test('a bundle in a bundle takes its own room and that of what it has', () => {
  const bundle = (id: number): ItemLike => ({ name: 'bundle', count: 1, ...(id && { nbt: root({ bundle_id: int(id) }) }) }), inside = (slot: number, dynamicId: number): Place => ({ container: 'dynamic', slot, dynamicId })
  const { state, at } = playing('inventory', [[own(0), bundle(0)], [inside(0, 0), bundle(2)], [inside(0, 2), sticks(10)], [own(1), sticks(64)]], { version: '1.26.70' })
  assert.deepEqual([draftOf('fillBundle', { bundle: own(0), from: own(1) }, state).at(inside(1, 0))?.count, at(own(1))], [50, '64 stick'])
})

test('a villager: an offer that is chosen gets its price from the player, and its result is taken when the price is there', () => {
  const stackOf = (name: string, count: number) => compound({ Name: string(`minecraft:${name}`), Count: int(count), Damage: int(0) })
  const { client, client: { pointer }, state, at, connection, sent } = playing('trading', [[own(0), { name: 'diamond', count: 3 }], [own(1), sticks(5)]])
  state.screen.offers = [{ netId: int(1), buyA: stackOf('stick', 2), sell: stackOf('diamond', 1) }, { netId: int(2), buyA: stackOf('diamond', 1), buyB: stackOf('stick', 9), sell: stackOf('stick', 1) }]
  pointer.takeResult()
  assert.deepEqual(connection.names(), [])
  pointer.choose(0)
  assert.deepEqual([at(TRADE.first), at(own(1))], ['5 stick', undefined])
  pointer.takeResult()
  assert.deepEqual([at(CURSOR), at(TRADE.first)], ['1 diamond', '3 stick'])
  pointer.choose(1)
  assert.deepEqual([at(TRADE.first), at(TRADE.second)], ['3 diamond', '3 stick'])
  const requests = sent().length
  pointer.takeResult()
  pointer.choose(5)
  assert.deepEqual([sent().length, at(TRADE.first), at(TRADE.second)], [requests + 2, undefined, undefined])
  pointer.leave()
  client.internals.pointer.finish()
  const closed = connection.sent.at(-1)
  assert.equal(closed?.name === 'container_close' && closed.params.window_id, 'none')
})

test('the creative inventory: a stack with the left button, one with the right, and what is held is thrown away first', () => {
  const { client: { pointer }, state, at, sent } = playing('inventory', [])
  state.globals.creative = [{ id: 3, item: { name: 'stick', count: 1, metadata: 0, stackId: 0 } }]
  pointer.takeCreative(3, { button: 'right' })
  assert.equal(at(CURSOR), '1 stick')
  pointer.takeCreative(3)
  assert.equal(at(CURSOR), undefined)
  pointer.takeCreative(3)
  pointer.press(own(8))
  pointer.takeCreative(3, { shift: true })
  pointer.takeCreative(3, { to: own(4) })
  pointer.takeCreative(9)
  assert.deepEqual([at(own(8)), at(own(0)), at(own(4)), sent().at(-1)], ['64 stick', '64 stick', '64 stick', ['craft_creative', 'results_deprecated', 'place']])
})

test('the anvil shows no result for an empty slot, nor when the material does nothing', () => {
  const taken = (...items: Array<[Place, ItemLike]>) => { const { client, connection } = playing('anvil', items); client.pointer.takeResult(); return connection.names().includes('item_stack_request') }
  const sword = (damage?: number): ItemLike => ({ name: 'iron_sword', count: 1, ...(damage && { nbt: root({ Damage: int(damage) }) }) })
  assert.deepEqual([taken(), taken([ANVIL.input, sword()], [ANVIL.material, sword()]), taken([ANVIL.input, sword(9)], [ANVIL.material, sword()]), taken([ANVIL.input, sword()], [ANVIL.material, { name: 'enchanted_book', count: 1 }]), taken([ANVIL.input, sticks(1)], [ANVIL.material, sticks(1)]), taken([ANVIL.input, sword()], [ANVIL.material, { ...sword(), nbt: root({ ench: compounds([]) }) }])], [false, false, true, true, false, true])
})

test('a stack that goes back into two slots takes two requests, and one that has gone back does not go again', () => {
  const { client, client: { pointer }, connection, at } = playing('anvil', [[own(0), sticks(60)], [ANVIL.input, sticks(10)]])
  pointer.giveBack()
  assert.deepEqual([at(own(0)), at(own(1)), connection.requests().map(({ actions }) => actions.length)], ['64 stick', '6 stick', [1, 1]])
  pointer.leave({ gives: false })
  client.internals.pointer.finish()
  assert.deepEqual(connection.names(), ['item_stack_request', 'container_close'])
})

test('the client says once that the server has written into a slot that the window does not have', () => {
  const { connection } = playing('anvil', [])
  connection.receive('inventory_slot', { window_id: 5, slot: 1, item: { network_id: 0 } })
  const [first, ...more] = connection.sent
  assert.deepEqual([first?.name === 'inventory_transaction' && first.params.transaction.transaction_type, more.filter(({ name }) => name === 'inventory_transaction')], ['inventory_mismatch', []])
})

test('an empty slot of a crafter is shut with a click, and opened again', () => {
  const { client: { pointer, state }, connection, sent } = playing('crafter', [[own(0), sticks(5)], [chest(1), sticks(1)]]), at = { x: 1, y: 100, z: 2 }
  state.screen.window!.position = at
  const toggles = () => connection.sent.flatMap(p => p.name === 'toggle_crafter_slot_request' ? [`${p.params.slot} ${p.params.disabled}`] : [])
  pointer.click(chest(3))
  state.world.blockEntities.set(blockKey(at), root({ disabled_slots: short(0b1000) }))
  pointer.click(chest(3))
  pointer.click(own(5))
  assert.deepEqual([toggles(), sent().length], [['3 true', '3 false'], 0])
  pointer.click(chest(1))
  assert.deepEqual([toggles().length, sent().length], [2, 1], 'what is in a slot is taken')
})

test('the screen of a lectern closes with its page, and the server does not answer', async () => {
  const page = async (nbt?: NBT, chosen?: number) => {
    const { client, client: { pointer, state }, connection, clock } = playing('lectern', []), at = { x: 1, y: 100, z: 2 }
    state.screen.window!.position = at
    if (nbt) state.world.blockEntities.set(blockKey(at), nbt)
    if (chosen !== undefined) pointer.choose(chosen)
    pointer.leave()
    await clock.tick()
    assert.deepEqual([client.state.screen.window, connection.names().includes('container_close')], [undefined, false])
    return connection.sent.flatMap(p => p.name === 'lectern_update' ? [[p.params.page, p.params.page_count]] : [])
  }
  const book = root({ page: int(2), totalPages: int(6), book: compound({}) })
  assert.deepEqual([await page(), await page(book), await page(book, 4)], [[[0, 0]], [[2, 6]], [[4, 6], [4, 6]]])
})

test('the screen of a structure block closes with what it shows', async () => {
  const { client, client: { pointer, state }, connection, clock } = playing('structure_editor', [])
  state.screen.window!.position = { x: 1, y: 100, z: 2 }
  pointer.leave()
  await clock.tick()
  assert.deepEqual([client.state.screen.window, connection.names().filter(name => /container_close|structure/.test(name))], [undefined, ['structure_block_update']])
})

test('a glass pane beside a map makes a locked copy of it', () => {
  const map: ItemLike = { name: 'filled_map', count: 1, nbt: root({ map_uuid: { type: 'long', value: [-2, 26] } as Tag }) }, pane = { name: 'glass_pane', count: 1 }
  const lock = { ...recipe(9, '', [], [], { kind: 'multi' }), uuid: '5343c1ca-e434-2260-4b02-70ffebb1b78b' }
  const { client: { pointer }, connection, at, sent } = playing('cartography', [[CARTOGRAPHY.input, map], [CURSOR, pane], [own(1), sticks(1)]], { recipes: [lock] })
  const copies = () => connection.sent.flatMap(p => p.name === 'map_create_locked_copy' ? [p.params.original_map_id] : [])
  pointer.click(CARTOGRAPHY.additional)
  assert.deepEqual([copies(), connection.names().at(-1)], [[-8589934566n], 'item_stack_request'], 'before the request')
  pointer.takeResult()
  assert.deepEqual([at(CURSOR), sent().at(-1)?.[0], copies().length], ['1 filled_map', 'optional', 1])
  const unknown = playing('cartography', [[CARTOGRAPHY.input, { name: 'filled_map', count: 1 }], [CURSOR, pane]])
  unknown.client.pointer.click(CARTOGRAPHY.additional)
  assert.ok(!unknown.connection.names().includes('map_create_locked_copy'), 'a map without an id')
})

test('the shift key sends a stack to the screen, or from the hotbar to the others and back', () => {
  const sent = (window: Parameters<typeof playing>[0], from: Place, name: string, to: Place, count = 3) => {
    const { client: { pointer }, at } = playing(window, [[from, { name, count }]])
    pointer.shiftClick(from)
    return at(to)
  }
  assert.equal(sent('container', own(4), 'stick', chest(0)), '3 stick')
  assert.equal(sent('inventory', own(4), 'stick', own(9)), '3 stick')
  assert.equal(sent('workbench', own(12), 'stick', own(0)), '3 stick')
  assert.equal(sent('furnace', own(4), 'coal', { container: 'furnace_fuel', slot: 1 }), '3 coal')
  assert.equal(sent('smoker', own(4), 'beef', { container: 'smoker_ingredient', slot: 0 }), '3 beef')
  assert.equal(sent('enchantment', own(4), 'lapis_lazuli', { container: 'enchanting_lapis', slot: 15 }), '3 lapis_lazuli')
  assert.equal(sent('beacon', own(4), 'iron_ingot', { container: 'beacon_payment', slot: 27 }), '1 iron_ingot')
  assert.equal(sent('anvil', own(4), 'iron_sword', ANVIL.input, 1), '1 iron_sword')
  const { client: { pointer }, connection } = playing('container', [])
  pointer.shiftClick(own(0))
  assert.deepEqual(connection.sent, [])
})

test('a number key changes a slot and one of the hotbar, but not in a furnace, and takes a result to an empty one', () => {
  const { client: { pointer }, at } = playing('container', [[chest(0), sticks(3)]])
  pointer.numberKey(chest(0), 2)
  assert.deepEqual([at(chest(0)), at(own(2))], [undefined, '3 stick'])
  const furnace = playing('furnace', [[own(2), { name: 'coal', count: 3 }]])
  furnace.client.pointer.numberKey({ container: 'furnace_fuel', slot: 1 }, 2)
  assert.deepEqual(furnace.sent(), [])
  const grid = cells({ 28: { name: 'planks', count: 1 }, 30: { name: 'planks', count: 1 } })
  const free = playing('inventory', grid, { recipes: [STICKS] })
  free.client.pointer.takeResult(false, 8)
  assert.equal(free.at(own(8)), '4 stick')
  const taken = playing('inventory', [...grid, [own(8), sticks(1)]], { recipes: [STICKS] })
  taken.client.pointer.takeResult(false, 8)
  assert.deepEqual(taken.sent(), [])
})

test('the drop key drops one of the cursor, or from the slot under it', () => {
  const { client: { pointer }, at } = playing('container', [[chest(0), sticks(5)]])
  pointer.dropKey()
  pointer.dropKey(chest(1))
  pointer.dropKey(chest(0))
  assert.equal(at(chest(0)), '4 stick')
  pointer.dropKey(chest(0), true)
  assert.equal(at(chest(0)), undefined)
  const held = playing('container', [[CURSOR, sticks(5)], [chest(0), sticks(5)]])
  held.client.pointer.dropKey(chest(0), true)
  held.client.pointer.dropKey(chest(0))
  assert.deepEqual([held.at(CURSOR), held.at(chest(0))], ['4 stick', '5 stick'])
})

test('the second click of two gathers, or sends a full stack on', () => {
  const twice = (from: Place, items: Array<[Place, ItemLike]>, window: Parameters<typeof playing>[0] = 'container') => {
    const game = playing(window, items)
    game.client.pointer.click(from)
    game.client.pointer.clickAgain(from)
    return game
  }
  const full = twice(chest(0), [[chest(0), sticks(64)]])
  assert.deepEqual([full.at(CURSOR), full.at(chest(0)), full.at(own(0)), said(full)], [undefined, undefined, '64 stick', ['item_stack_request', 'item_stack_request']])
  assert.equal(twice(chest(0), [[chest(0), sticks(5)], [chest(3), sticks(4)]]).at(CURSOR), '9 stick')
  assert.equal(twice(chest(0), [[CURSOR, sticks(5)]]).at(CURSOR), '5 stick')
  const offhand: Place = { container: 'offhand', slot: 1 }, output: Place = { container: 'furnace_output', slot: 2 }
  assert.equal(twice(offhand, [[offhand, { name: 'arrow', count: 64 }]], 'inventory').at(offhand), '64 arrow')
  assert.equal(twice(output, [[output, { name: 'iron_ingot', count: 64 }]], 'furnace').at(CURSOR), '64 iron_ingot')
})

test('of two recipes for the same, a grid filled by hand makes the first and the recipe book takes the last', () => {
  const twin = { ...STICKS, id: 2 }
  const chosen = (use: (pointer: Playing['client']['pointer']) => void, items: Array<[Place, ItemLike]>) => {
    const { client: { pointer }, connection, at } = playing('inventory', items, { recipes: [STICKS, twin] })
    use(pointer)
    const ids = connection.requests().flatMap(({ actions }) => actions).flatMap(action => 'recipe_network_id' in action ? [action.recipe_network_id] : [])
    return [ids, at(CURSOR), at(own(0))]
  }
  const planks = { name: 'planks', count: 1 }
  assert.deepEqual(chosen(pointer => { pointer.takeResult() }, cells({ 28: planks, 30: planks })), [[1], '4 stick', undefined])
  assert.deepEqual(chosen(pointer => { pointer.select(STICKS); pointer.takeResult() }, [[own(0), { name: 'planks', count: 2 }]]), [[2], '4 stick', undefined])
  assert.deepEqual(chosen(pointer => { pointer.select(STICKS, { take: true, shift: true }) }, [[own(0), { name: 'planks', count: 2 }]]), [[2], undefined, '4 stick'])
})
