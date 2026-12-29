import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Equip } from '../state/screen.ts'
import { own, type Place } from '../state/inventory.ts'
import type { ItemLike } from '../protocol/items.ts'
import { playing } from '../../test/support/fake.ts'

const SADDLE = { name: 'saddle', count: 1 }, ARMOR = { name: 'iron_horse_armor', count: 1 }, CARPET = { name: 'red_carpet', count: 1 }

function mount (equips: Equip[], size: number, items: Array<[Place, ItemLike]>) {
  const all = playing('horse', items), { state, client } = all
  state.screen.window!.equips = equips
  state.inventory.size = size
  return { ...all, screen: client.screen('horse') }
}

test('a horse wears a saddle and armor, and has no chest', async () => {
  const { screen, at } = mount(['saddle', 'armor'], 2, [[own(0), SADDLE], [own(1), ARMOR]])
  assert.deepEqual([screen.saddle, screen.armor, screen.hasChest, screen.items()], [undefined, undefined, false, []])
  await screen.putSaddle()
  await screen.putArmor(/horse_armor/)
  assert.deepEqual([screen.saddle?.name, screen.armor?.name, at({ container: 'horse_equip', slot: 1 })], ['saddle', 'iron_horse_armor', '1 iron_horse_armor'])
  assert.deepEqual([(await screen.takeArmor()).item.name, (await screen.takeSaddle()).item.name], ['iron_horse_armor', 'saddle'])
})

test('the chest of a donkey comes after its saddle, and a llama wears only a carpet', async () => {
  const donkey = mount(['saddle'], 16, [[own(0), SADDLE], [own(1), { name: 'stick', count: 40 }]])
  assert.equal(await donkey.screen.deposit('stick', 40), 40)
  assert.deepEqual([donkey.screen.hasChest, donkey.screen.items().map(({ place }) => place)], [true, [{ container: 'container', slot: 1 }]])
  assert.throws(() => donkey.screen.putArmor(/armor/), { code: 'not_possible', message: 'It wears no armor' })
  assert.deepEqual(donkey.screen.slot(0), { container: 'horse_equip', slot: 0 })
  const llama = mount(['armor'], 1, [[own(0), CARPET]])
  await llama.screen.putArmor('red_carpet')
  assert.deepEqual([llama.screen.saddle, llama.screen.armor?.name, llama.at({ container: 'horse_equip', slot: 0 })], [undefined, 'red_carpet', '1 red_carpet'])
})
