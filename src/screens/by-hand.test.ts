// Each slot of a workstation by itself: what is in it, putting something in and taking it out.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { settled } from '../client/clock.ts'
import type { Item } from '../protocol/items.ts'
import { compound, int, string } from '../protocol/nbt.ts'
import type { WindowType } from '../protocol/packets.ts'
import { own, type Stack } from '../state/inventory.ts'
import { playing, recipe } from '../../test/support/fake.ts'
import type { ScreenKind } from './index.ts'

/** The player has 3 sticks and a diamond. */
const open = <Kind extends ScreenKind>(window: WindowType, kind: Kind, options?: Parameters<typeof playing>[2]) => {
  const all = playing(window, [[own(0), { name: 'stick', count: 3 }], [own(1), { name: 'diamond', count: 1 }]], options)
  return { ...all, screen: all.client.screen(kind) }
}
/** Puts sticks in and takes them out again, and gives how many there were. */
async function around (put: () => Promise<number>, has: () => Item | undefined, take: () => Promise<Stack>): Promise<number[]> {
  const counts = [await put(), has()?.count ?? 0, (await take()).item.count]
  assert.equal(has(), undefined)
  return counts
}

test('slots that take a stack', async () => {
  const cartography = open('cartography', 'cartography_table').screen, loom = open('loom', 'loom').screen, smithing = open('smithing_table', 'smithing_table').screen, trading = open('trading', 'trading').screen
  const brewing = open('brewing_stand', 'brewing_stand').screen, stones = open('stonecutter', 'stonecutter').screen
  const all = [
    () => around(() => cartography.putInput('stick'), () => cartography.input, () => cartography.takeInput()), () => around(() => cartography.putAdditional('stick'), () => cartography.additional, () => cartography.takeAdditional()),
    () => around(() => loom.putInput('stick'), () => loom.input, () => loom.takeInput()), () => around(() => loom.putDye('stick'), () => loom.dye, () => loom.takeDye()), () => around(() => loom.putMaterial('stick'), () => loom.material, () => loom.takeMaterial()),
    () => around(() => smithing.putInput('stick'), () => smithing.input, () => smithing.takeInput()), () => around(() => smithing.putMaterial('stick'), () => smithing.material, () => smithing.takeMaterial()), () => around(() => smithing.putTemplate('stick'), () => smithing.template, () => smithing.takeTemplate()),
    () => around(() => trading.putFirst('stick'), () => trading.first, () => trading.takeFirst()), () => around(() => trading.putSecond('stick'), () => trading.second, () => trading.takeSecond()),
    () => around(() => brewing.putIngredient('stick'), () => brewing.ingredient, () => brewing.takeIngredient()), () => around(() => brewing.putFuel('stick'), () => brewing.fuel, () => brewing.takeFuel()),
    () => around(() => stones.putInput('stick'), () => stones.input, () => stones.takeInput())
  ]
  for (const goes of all) assert.deepEqual(await goes(), [3, 3, 3])
})

test('slots that take one', async () => {
  const beacon = open('beacon', 'beacon').screen, grindstone = open('grindstone', 'grindstone').screen, enchanting = open('enchantment', 'enchanting_table').screen, brewing = open('brewing_stand', 'brewing_stand').screen
  const all = [
    () => around(() => beacon.putPayment('stick'), () => beacon.payment, () => beacon.takePayment()),
    () => around(() => grindstone.putInput('stick'), () => grindstone.input, () => grindstone.takeInput()), () => around(() => grindstone.putAdditional('stick'), () => grindstone.additional, () => grindstone.takeAdditional()),
    () => around(() => enchanting.putInput('stick'), () => enchanting.input, () => enchanting.takeInput()),
    () => around(() => brewing.putBottle('stick', 2), () => brewing.bottles[2], () => brewing.takeBottle(2))
  ]
  for (const goes of all) assert.deepEqual(await goes(), [1, 1, 1])
  assert.throws(() => brewing.takeBottle(3), { code: 'not_possible', message: /0, 1 and 2, not 3/ })
})

test('the enchanting table: lapis lazuli that is there counts', async () => {
  const { client, connection, at } = playing('enchantment', [[own(0), { name: 'iron_sword', count: 1 }], [own(1), { name: 'lapis_lazuli', count: 9 }]]), screen = client.screen('enchanting_table')
  assert.equal(await screen.putLapis(2), 2)
  const enchanted = screen.enchant({ item: 'iron_sword', offer: 2 })
  await settled()
  assert.deepEqual([screen.offers, screen.lapis?.count], [[], 3])
  connection.receive('player_enchant_options', { options: [1, 2, 3].map(option_id => ({ option_id, cost: option_id, equip_enchants: [], held_enchants: [], self_enchants: [] })) })
  await enchanted
  assert.deepEqual([screen.offers.map(({ cost }) => cost), at(own(1)), screen.lapis], [[1, 2, 3], '6 lapis_lazuli', undefined])
  await screen.putLapis()
  assert.equal((await screen.takeLapis(4)).item.count, 4)
})

test('the brewing stand: how long, and how much fuel', () => {
  const { screen, connection } = open('brewing_stand', 'brewing_stand')
  assert.deepEqual([screen.timeLeft, screen.charges], [0, 0])
  for (const [property, value] of [[0, 380], [1, 19]]) connection.receive('container_set_data', { window_id: 5, property, value })
  assert.deepEqual([screen.timeLeft, screen.charges], [380, 19])
})

test('the stonecutter: what the stone in it can be cut to', async () => {
  const { screen, at } = open('stonecutter', 'stonecutter', { recipes: [recipe(5, 'stonecutter', ['stick'], [{ name: 'planks', count: 2 }])] })
  assert.equal(screen.recipes.length, 0)
  await screen.putInput('stick')
  assert.deepEqual(screen.recipes.map(({ results: [result] }) => result?.name), ['planks'])
  assert.equal(at((await screen.takeResult({ result: 'planks' })).place), '2 planks')
})

test('a villager: an offer by what is sold', async () => {
  const { screen, state, at } = open('trading', 'trading', { more: ['book'] }), stackOf = (name: string) => compound({ Name: string(`minecraft:${name}`), Count: int(1), Damage: int(0) })
  state.screen.offers = [{ netId: int(6), buyA: stackOf('diamond'), sell: stackOf('stick') }, { netId: int(7), buyA: stackOf('stick'), sell: stackOf('book') }]
  assert.equal(at((await screen.buy({ offer: 'book', times: 3 })).place), '3 book')
  await screen.putFirst('diamond')
  assert.equal(at((await screen.takeResult({ offer: 0 })).place), '1 stick')
  await assert.rejects(screen.buy({ offer: /apple/ }), { code: 'not_possible', message: 'The villager has no offer /apple/' })
})
