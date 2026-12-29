import assert from 'node:assert/strict'
import { test } from 'node:test'
import { own } from '../state/inventory.ts'
import { playing } from '../../test/support/fake.ts'

test('a pattern that needs no item, and one that does', async () => {
  const { client, at } = playing('loom', [[own(0), { name: 'banner', count: 2 }], [own(1), { name: 'red_dye', count: 2 }], [own(2), { name: 'creeper_banner_pattern', count: 1 }]])
  const { place: to } = await client.screens.open('loom').weave({ banner: 'banner', dye: 'red_dye', pattern: 'bo' })
  assert.equal(at(to), '1 banner')
  await client.screens.open('loom').weave({ banner: item => item.nbt === undefined, dye: 'red_dye', pattern: 'cre', material: 'creeper_banner_pattern' })
  assert.equal(at({ container: 'loom_material', slot: 11 }), '1 creeper_banner_pattern') // it is not used up
})
