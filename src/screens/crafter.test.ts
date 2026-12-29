import assert from 'node:assert/strict'
import { test } from 'node:test'
import { settled } from '../client/clock.ts'
import { int, root, short } from '../protocol/nbt.ts'
import { own, type Place } from '../state/inventory.ts'
import type { ItemLike } from '../protocol/items.ts'
import type { Recipe } from '../state/recipes.ts'
import { blockKey } from '../state/world.ts'
import { playing, recipe } from '../../test/support/fake.ts'

const AT = { x: 1, y: 100, z: 2 }
const PLANK = { type: 'tag', tag: 'minecraft:planks', count: 1 } as const
const STICK = recipe(5, 'crafting_table', [PLANK, PLANK], [{ name: 'stick', count: 4 }], { width: 1, height: 2, kind: 'shaped' })
const cell = (slot: number): Place => ({ container: 'container', slot })

/** On a server that shuts what it is asked to. */
function crafter (items: Array<[Place, ItemLike]>, recipes: Recipe[] = [STICK]) {
  const all = playing('crafter', items, { recipes, more: ['stick'] }), { client, state, connection } = all
  state.screen.window!.position = AT
  let shut = 0
  const crafts = (ticks: number) => { state.world.blockEntities.set(blockKey(AT), root({ disabled_slots: short(shut), crafting_ticks_remaining: int(ticks) })) }
  const queue = connection.queue.bind(connection)
  connection.queue = (name, params) => {
    queue(name, params)
    if (name !== 'toggle_crafter_slot_request') return
    const { slot, disabled } = params as { slot: number, disabled: boolean }
    shut = disabled ? shut | 1 << slot : shut & ~(1 << slot)
    crafts(0)
  }
  crafts(0)
  return { ...all, crafts, screen: client.screen('crafter') }
}

test('a recipe is laid, and the other cells are shut', async () => {
  const { screen, at } = crafter([[own(0), { name: 'planks', count: 9 }]])
  assert.equal(screen.recipe, undefined)
  await screen.shutCell(3)
  assert.equal(await screen.lay('stick', 2), STICK)
  assert.deepEqual([screen.shut, at(cell(0)), at(cell(3)), at(own(0)), screen.recipe, screen.grid.filter(Boolean).length], [[1, 2, 4, 5, 6, 7, 8], '2 planks', '2 planks', '5 planks', STICK, 2])
  assert.equal(await screen.deposit('planks'), 5)
  assert.deepEqual([screen.items().length, at(cell(0))], [2, '7 planks'], 'a shut cell takes nothing')
  await assert.rejects(screen.lay('stick'), { code: 'not_possible', message: /already/ })
  await assert.rejects(screen.shutCell(0), { code: 'not_possible', message: /cell 0/ })
  await screen.shutCell(1, false)
  await screen.shutCell(1, false)
  assert.equal(screen.shut.length, 6)
})

test('by hand, and without shutting cells', async () => {
  const { screen, at } = crafter([[own(0), { name: 'planks', count: 4 }]])
  await screen.putCell('planks', 4, 2)
  assert.equal(at(cell(4)), '2 planks')
  await screen.takeCell(4)
  await assert.rejects(async () => { await screen.putCell('planks', 9) }, { code: 'not_possible', message: /0 to 8/ })
  await screen.lay(STICK, 1, { shut: false })
  assert.deepEqual(screen.shut, [])
})

test('a recipe that cannot be laid', async () => {
  const none = crafter([[own(0), { name: 'planks', count: 1 }]]), large = recipe(9, 'crafting_table', Array.from({ length: 10 }, () => PLANK), [{ name: 'cake', count: 1 }])
  await assert.rejects(none.screen.lay(large), { code: 'not_possible', message: /fits into a crafter/ })
  await assert.rejects(none.screen.lay('cake'), { code: 'not_possible', message: /no recipe for cake/ })
  await assert.rejects(none.screen.lay('stick'), { code: 'not_possible', message: /not what 1 stick takes/ })
})

test('it crafts: what it has thrown out', async () => {
  const { screen, crafts, state, clock } = crafter([[cell(0), { name: 'planks', count: 1 }], [cell(3), { name: 'planks', count: 1 }]])
  const step = async () => { await settled(); await clock.tick() }
  crafts(4)
  const made = screen.crafted()
  await step()
  crafts(0)
  await step()
  state.inventory.clear('open')
  crafts(5)
  await step()
  assert.deepEqual(await made, { name: 'stick', count: 4, metadata: 0, stackId: 0 })
  crafts(0)
  const other = screen.crafted()
  await step()
  crafts(5)
  await step()
  assert.equal(await other, undefined, 'the client does not know what')
})
