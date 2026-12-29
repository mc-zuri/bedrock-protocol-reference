import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ANVIL } from '../actions/slots.ts'
import { int, root } from '../protocol/nbt.ts'
import { own } from '../state/inventory.ts'
import { playing } from '../../test/support/fake.ts'

test('repairs with a material, or renames only', async () => {
  const { client, sent, at } = playing('anvil', [[own(0), { name: 'iron_sword', count: 1, nbt: root({ Damage: int(200) }) }], [own(1), { name: 'iron_ingot', count: 5 }]])
  const { place: to } = await client.screen('anvil').combine({ item: 'iron_sword', material: 'iron_ingot', count: 2, name: 'New' })
  assert.deepEqual([at(to), at(own(1)), at(ANVIL.material)], ['1 iron_sword', '3 iron_ingot', undefined])
  assert.deepEqual(sent().at(-1), ['optional', 'consume', 'consume', 'take'])
  assert.equal(at((await client.screen('anvil').combine({ item: 'iron_sword', name: 'Newer' })).place), '1 iron_sword')
  assert.deepEqual(sent().at(-1), ['optional', 'consume', 'take'])
})

test('by hand: only as much of the material as it needs, and what it costs', async () => {
  const { client, at } = playing('anvil', [[own(0), { name: 'iron_sword', count: 1, nbt: root({ Damage: int(70), RepairCost: int(3) }) }], [own(1), { name: 'iron_ingot', count: 5 }]]), screen = client.screen('anvil')
  assert.equal(screen.cost(), undefined)
  await assert.rejects(screen.takeResult(), /anvil_input 1 is empty/)
  assert.deepEqual([await screen.putInput('iron_sword'), await screen.putMaterial('iron_ingot')], [1, 5])
  assert.deepEqual([screen.input?.name, screen.material?.count, screen.cost(), screen.cost('New')], ['iron_sword', 5, 5, 6])
  assert.equal(at((await screen.takeResult()).place), '1 iron_sword')
  assert.equal((await screen.takeMaterial(2)).item.count, 2)
  await screen.putInput('iron_sword')
  assert.equal((await screen.takeInput()).item.name, 'iron_sword')
  assert.equal(at(ANVIL.material), '1 iron_ingot')
})
