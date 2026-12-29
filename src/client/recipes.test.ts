import assert from 'node:assert/strict'
import { test } from 'node:test'
import { settled } from './clock.ts'
import { MissingItemsError } from '../state/craft-plan.ts'
import { own } from '../state/inventory.ts'
import { columnAt, setBlock } from '../state/world.ts'
import { playing, recipe } from '../../test/support/fake.ts'

const AT = { x: 1, y: 100, z: 2 }
const RECIPES = [recipe(1, 'crafting_table', ['planks'], [{ name: 'stick', count: 2 }]), recipe(2, 'crafting_table', Array<string>(5).fill('stick'), [{ name: 'diamond', count: 1 }]), recipe(3, 'crafting_table', ['planks'], [])]
const crafting = (window?: 'inventory' | 'workbench' | 'anvil') => playing(window, [[own(0), { name: 'planks', count: 9 }]], { recipes: RECIPES })

test('the plan does nothing', () => {
  const { client, sent } = crafting()
  assert.deepEqual(client.recipes.for('stick').map(({ id }) => id), [1])
  const { steps, missing, needsTable } = client.recipes.plan('diamond')
  assert.deepEqual([steps.map(({ recipe: { id }, times }) => [id, times]), missing, needsTable], [[[1, 3], [2, 1]], [], true])
  assert.equal(client.recipes.plan('stick', 20).missing[0]?.count, 1)
  assert.throws(() => client.recipes.plan(/^ca/), { code: 'not_possible', message: 'The server has no recipe for /^ca/' })
  assert.throws(() => client.recipes.plan(() => false), /for such item/)
  assert.throws(() => client.recipes.plan({ ...RECIPES[2]!, name: 'nothing' }), /for nothing/)
  assert.deepEqual(sent(), [])
})

test('player.craft: in the screen of the player, which it opens and closes', async () => {
  const { client, connection } = crafting(), made = client.player.craft('stick', 3)
  await settled()
  connection.receive('container_open', { window_id: 1, window_type: 'inventory', coordinates: AT, runtime_entity_id: 1n })
  assert.equal(await made, 4)
  assert.deepEqual([client.inventory.count('stick'), client.state.screen.window], [4, undefined])
  assert.deepEqual(connection.names(), ['interact', 'item_stack_request', 'container_close'])
})

test('player.craft: at a crafting table: the one that is given, or the nearest', async () => {
  for (const given of [true, false]) {
    const { client, connection, state } = crafting()
    if (!given) {
      await assert.rejects(client.player.craft('diamond'), { code: 'not_possible', message: 'diamond needs a crafting table, and none is within reach' })
      columnAt(state.world, 0, 0)
      setBlock(state.world, AT, state.world.registry.blocksByName['crafting_table']!.defaultState!)
    }
    const made = client.player.craft(RECIPES[1]!, 1, given ? { table: AT } : {})
    await settled()
    connection.receive('container_open', { window_id: 3, window_type: 'workbench', coordinates: AT, runtime_entity_id: -1n })
    assert.equal(await made, 1)
    assert.deepEqual([client.inventory.count('diamond'), state.screen.window], [1, undefined])
  }
})

test('player.craft: in the screen that is open, which stays open', async () => {
  for (const [window, what] of [['inventory', 'stick'], ['workbench', 'diamond']] as const) {
    const { client, state } = crafting(window)
    await client.player.craft(what)
    assert.equal(state.screen.window?.type, window)
  }
})

test('player.craft: what is missing, before anything is opened', async () => {
  const { client, connection } = crafting()
  await assert.rejects(client.player.craft('diamond', 9), (error: unknown) => error instanceof MissingItemsError && error.message === 'Missing for 9 diamond: 27 stick')
  assert.deepEqual(connection.names(), [])
})
