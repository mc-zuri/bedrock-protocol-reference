import assert from 'node:assert/strict'
import { test } from 'node:test'
import { own } from '../state/inventory.ts'
import { playing, recipe } from '../../test/support/fake.ts'

test('with a template, and without one before 1.20', async () => {
  const sword: Parameters<typeof playing>[1] = [[own(0), { name: 'diamond_sword', count: 1 }], [own(1), { name: 'netherite_ingot', count: 1 }], [own(2), { name: 'netherite_upgrade_smithing_template', count: 1 }]]
  const result = { name: 'netherite_sword', count: 1 }
  const now = playing('smithing_table', sword, { more: ['netherite_sword'], recipes: [recipe(5, 'smithing_table', ['netherite_upgrade_smithing_template', 'diamond_sword', 'netherite_ingot'], [result])] })
  assert.equal(now.at((await now.client.screens.open('smithing_table').smith({ item: 'diamond_sword', material: 'netherite_ingot', template: 'netherite_upgrade_smithing_template' })).place), '1 netherite_sword')
  const old = playing('smithing_table', sword, { version: '1.19.40', more: ['netherite_sword'], recipes: [recipe(5, 'smithing_table', ['diamond_sword', 'netherite_ingot'], [result])] })
  assert.equal(old.at((await old.client.screens.open('smithing_table').smith({ item: 'diamond_sword', material: 'netherite_ingot' })).place), '1 netherite_sword')
})
