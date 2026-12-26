// Each workstation: what is put where, what the request says, and where the result is.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compound, int, root, string } from '@bedrock-reference/core/nbt'
import { ANVIL, FURNACE } from './actions/index.ts'
import { own } from './inventory.ts'
import { anvil, beacon, brew, cartography, enchant, grindstone, loom, smelt, smith, stonecut, trade } from './stations.ts'
import { playing, recipe, settled, stack } from '../test/fake.ts'

test('a station needs its screen', async () => {
  await assert.rejects(anvil(playing(undefined, []).client, { item: 'iron_sword' }), /Open a anvil first: nothing is open/)
  await assert.rejects(loom(playing('anvil', []).client, { banner: 'banner', dye: 'red_dye', pattern: 'bo' }), /Open a loom first: a anvil is open/)
  await assert.rejects(smelt(playing('anvil', []).client, { item: 'beef' }), /Open a furnace/)
})

test('anvil: repairs with a material, or renames only', async () => {
  const { client, sent, at } = playing('anvil', [[own(0), { name: 'iron_sword', count: 1 }], [own(1), { name: 'iron_ingot', count: 5 }]])
  const to = await anvil(client, { item: 'iron_sword', material: 'iron_ingot', count: 2, name: 'New' })
  assert.deepEqual([at(to), at(own(1)), at(ANVIL.material)], ['1 iron_sword', '3 iron_ingot', undefined])
  assert.deepEqual(sent().at(-1), ['optional', 'consume', 'consume', 'take'])
  assert.equal(at(await anvil(client, { item: 'iron_sword', name: 'Newer' })), '1 iron_sword')
  assert.deepEqual(sent().at(-1), ['optional', 'consume', 'take'])
})

test('cartography table: a map with a compass, and a copy of nothing else', async () => {
  const recipes = [recipe(5, 'cartography_table', ['paper', 'compass'], [{ name: 'empty_map', count: 1, metadata: 2 }]), recipe(6, 'cartography_table', ['paper'], [{ name: 'empty_map', count: 1 }])]
  const { client, state } = playing('cartography', [[own(0), { name: 'paper', count: 2 }], [own(1), { name: 'compass', count: 1 }]], { recipes, more: ['empty_map'] })
  assert.equal(state.inventory.at(await cartography(client, { item: 'paper', additional: 'compass' }))?.metadata, 2)
  assert.equal(state.inventory.at(await cartography(client, { item: 'paper', name: 'Home' }))?.metadata, 0)
})

test('enchanting table: waits for the offers, and uses as many lapis lazuli as the offer costs', async () => {
  for (const [lapis, metadata] of [['lapis_lazuli', 0], ['dye', 4]] as const) {
    const { client, connection, at } = playing('enchantment', [[own(0), { name: 'iron_sword', count: 1 }], [own(1), { name: lapis, count: 4, metadata }]])
    const enchanted = enchant(client, { item: 'iron_sword', offer: 2 })
    await settled()
    const offer = { cost: 1, slot_flags: 0, equip_enchants: [], held_enchants: [{ id: 9, level: 1 }], self_enchants: [], name: 'x' }
    connection.receive('player_enchant_options', { options: [1, 2, 3].map(option_id => ({ ...offer, option_id })) })
    assert.equal(client.inventory.at(await enchanted)?.nbt?.value['ench']?.type, 'list')
    assert.equal(at(own(1)), `1 ${lapis}`)
  }
  const { client, connection } = playing('enchantment', [[own(0), { name: 'iron_sword', count: 1 }], [own(1), { name: 'lapis_lazuli', count: 1 }]])
  const first = enchant(client, { item: 'iron_sword' })
  await settled()
  connection.receive('player_enchant_options', { options: [{ option_id: 7, equip_enchants: [], held_enchants: [], self_enchants: [] }] })
  await first
  assert.ok(connection.requests().some(({ actions }) => actions.some(a => 'recipe_network_id' in a && a.recipe_network_id === 7)))
})

test('grindstone: one item, or two', async () => {
  const damaged = (Damage: number) => ({ name: 'iron_sword', count: 1, nbt: root({ Damage: int(Damage) }) })
  const { client, at, sent } = playing('grindstone', [[own(0), damaged(200)], [own(1), damaged(200)]])
  const to = await grindstone(client, { item: 'iron_sword', additional: 'iron_sword' })
  assert.deepEqual([at(to), sent().at(-1)], ['1 iron_sword', ['craft_grindstone_request', 'results_deprecated', 'consume', 'consume', 'take']])
  await grindstone(client, { item: 'iron_sword' })
  assert.deepEqual(sent().at(-1), ['craft_grindstone_request', 'results_deprecated', 'consume', 'take'])
})

test('loom: a pattern that needs no item, and one that does', async () => {
  const { client, at } = playing('loom', [[own(0), { name: 'banner', count: 2 }], [own(1), { name: 'red_dye', count: 2 }], [own(2), { name: 'creeper_banner_pattern', count: 1 }]])
  const to = await loom(client, { banner: 'banner', dye: 'red_dye', pattern: 'bo' })
  assert.equal(at(to), '1 banner')
  await loom(client, { banner: item => item.nbt === undefined, dye: 'red_dye', pattern: 'cre', material: 'creeper_banner_pattern' })
  assert.equal(at({ container: 'loom_material', slot: 11 }), '1 creeper_banner_pattern') // it is not used up
})

test('smithing table: with a template, and without one before 1.20', async () => {
  const sword: Parameters<typeof playing>[1] = [[own(0), { name: 'diamond_sword', count: 1 }], [own(1), { name: 'netherite_ingot', count: 1 }], [own(2), { name: 'netherite_upgrade_smithing_template', count: 1 }]]
  const result = { name: 'netherite_sword', count: 1 }
  const now = playing('smithing_table', sword, { more: ['netherite_sword'], recipes: [recipe(5, 'smithing_table', ['netherite_upgrade_smithing_template', 'diamond_sword', 'netherite_ingot'], [result])] })
  assert.equal(now.at(await smith(now.client, { item: 'diamond_sword', material: 'netherite_ingot', template: 'netherite_upgrade_smithing_template' })), '1 netherite_sword')
  const old = playing('smithing_table', sword, { version: '1.19.40', more: ['netherite_sword'], recipes: [recipe(5, 'smithing_table', ['diamond_sword', 'netherite_ingot'], [result])] })
  assert.equal(old.at(await smith(old.client, { item: 'diamond_sword', material: 'netherite_ingot' })), '1 netherite_sword')
})

test('stonecutter: one request, or one for each time on versions that cannot say how often', async () => {
  const recipes = [recipe(5, 'stonecutter', ['stone'], [{ name: 'stone_block_slab', count: 2, metadata: 1 }]), recipe(6, 'stonecutter', ['stone'], [{ name: 'stone_block_slab', count: 2, metadata: 5 }])]
  for (const [version, requests] of [['1.21.42', 1], ['1.20.10', 3]] as const) {
    const { client, at, sent } = playing('stonecutter', [[own(0), { name: 'stone', count: 4 }]], { version, recipes, more: ['stone_block_slab'] })
    assert.equal(at(await stonecut(client, { item: 'stone', result: 'stone_block_slab', times: 3 })), '6 stone_block_slab')
    assert.equal(sent().length, 1 + requests)
    const to = await stonecut(client, { item: 'stone', result: item => item.metadata === 5 })
    assert.equal(client.inventory.at(to)?.metadata, 5)
  }
})

test('stonecutter: a server that accepts and moves nothing', async () => {
  const { client, connection } = playing('stonecutter', [[own(0), { name: 'stone', count: 4 }]])
  connection.accepts = false
  const failed = assert.rejects(stonecut(client, { item: 'stone', result: 'stone' }), /The stonecutter is empty/)
  await settled()
  connection.answer(-1)
  await failed
})

test('beacon: pays, and has no second effect unless it is asked for', async () => {
  const { client, connection, at } = playing('beacon', [[own(0), { name: 'emerald', count: 3 }]])
  await beacon(client, { payment: 'emerald', primary: 1 })
  await beacon(client, { payment: 'emerald', primary: 1, secondary: 10 })
  assert.equal(at(own(0)), '1 emerald')
  assert.deepEqual(connection.requests().flatMap(r => r.actions).flatMap(a => 'secondary_effect' in a ? [a.secondary_effect] : []), [0, 10])
})

test('trading: puts both prices in, as often as asked', async () => {
  const stackOf = (name: string, count: number) => compound({ Name: string(`minecraft:${name}`), Count: int(count), Damage: int(0) })
  const { client, state, at } = playing('trading', [[own(0), { name: 'emerald', count: 9 }], [own(1), { name: 'book', count: 2 }]], { more: ['bookshelf'] })
  state.offers = [{ netId: int(7), buyA: stackOf('emerald', 4), buyB: stackOf('book', 1), sell: stackOf('bookshelf', 1) }]
  assert.equal(at(await trade(client, { offer: 0, times: 2 })), '2 bookshelf')
  assert.deepEqual([at(own(0)), state.inventory.count('book')], ['1 emerald', 0])
  await assert.rejects(trade(client, { offer: 1 }), /no offer 1/)
})

test('furnace: waits until all is done', async () => {
  const { client, connection, at } = playing('furnace', [[own(0), { name: 'beef', count: 2 }], [own(1), { name: 'coal', count: 1 }]])
  const done = smelt(client, { item: 'beef', fuel: 'coal', count: 2 })
  let ended = false
  void done.then(() => { ended = true })
  await settled()
  connection.receive('inventory_slot', { window_id: 5, slot: FURNACE.output.slot, item: stack('stick', 1, 60) })
  await settled()
  assert.equal(ended, false)
  connection.receive('inventory_slot', { window_id: 5, slot: FURNACE.output.slot, item: stack('stick', 2, 60) })
  assert.equal(at(await done), '2 stick')
})

test('furnace: without fuel, and not longer than the limit', async () => {
  const { client, clock } = playing('smoker', [[own(0), { name: 'beef', count: 1 }]])
  const failed = assert.rejects(smelt(client, { item: 'beef', limit: 3 }), /Waited 3 ticks for the furnace/)
  await settled()
  await clock.tick(3)
  await failed
})

test('brewing stand: waits until every potion has changed', async () => {
  const { client, connection, state } = playing('brewing_stand', [[own(0), { name: 'potion', count: 1 }], [own(1), { name: 'potion', count: 1 }], [own(2), { name: 'nether_wart', count: 1 }], [own(3), { name: 'blaze_powder', count: 1 }]])
  const done = brew(client, { ingredient: 'nether_wart', bottle: 'potion', bottles: 2 })
  await settled()
  const brewed = (slot: number) => {
    const item = state.inventory.at({ container: 'brewing_result', slot })
    assert.ok(item)
    state.inventory.setSlot('open', slot, { ...item, metadata: 4 })
    connection.receive('container_set_data', { window_id: 5, property: 0, value: 0 })
  }
  brewed(1)
  await settled()
  brewed(2)
  assert.deepEqual((await done).map(place => state.inventory.at(place)?.metadata), [4, 4])
})

test('brewing stand: one bottle, and other fuel', async () => {
  const { client, clock, at } = playing('brewing_stand', [[own(0), { name: 'potion', count: 1 }], [own(1), { name: 'nether_wart', count: 1 }], [own(2), { name: 'stick', count: 1 }]])
  const failed = assert.rejects(brew(client, { ingredient: 'nether_wart', bottle: 'potion', fuel: 'stick', limit: 1 }), /the brewing stand/)
  await settled()
  await clock.tick()
  await failed
  assert.equal(at({ container: 'brewing_fuel', slot: 4 }), '1 stick')
})
