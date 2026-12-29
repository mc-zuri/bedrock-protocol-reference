import assert from 'node:assert/strict'
import { test } from 'node:test'
import { settled } from '../client/clock.ts'
import { own } from '../state/inventory.ts'
import { playing } from '../../test/support/fake.ts'

test('waits for the offers, and uses as many lapis lazuli as the offer costs', async () => {
  for (const [lapis, metadata] of [['lapis_lazuli', 0], ['dye', 4]] as const) {
    const { client, connection, at } = playing('enchantment', [[own(0), { name: 'iron_sword', count: 1 }], [own(1), { name: lapis, count: 4, metadata }]])
    const enchanted = client.screens.open('enchanting_table').enchant({ item: 'iron_sword', offer: 2 })
    await settled()
    const offer = { cost: 1, slot_flags: 0, equip_enchants: [], held_enchants: [{ id: 9, level: 1 }], self_enchants: [], name: 'x' }
    connection.receive('player_enchant_options', { options: [1, 2, 3].map(option_id => ({ ...offer, option_id })) })
    assert.equal(client.inventory.at((await enchanted).place)?.nbt?.value['ench']?.type, 'list')
    assert.equal(at(own(1)), `1 ${lapis}`)
  }
  const { client, connection } = playing('enchantment', [[own(0), { name: 'iron_sword', count: 1 }], [own(1), { name: 'lapis_lazuli', count: 1 }]])
  const first = client.screens.open('enchanting_table').enchant({ item: 'iron_sword' })
  await settled()
  connection.receive('player_enchant_options', { options: [{ option_id: 7, equip_enchants: [], held_enchants: [], self_enchants: [] }] })
  await first
  assert.ok(connection.requests().some(({ actions }) => actions.some(a => 'recipe_network_id' in a && a.recipe_network_id === 7)))
})
