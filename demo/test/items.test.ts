import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compound, int, root, string } from '../../src/protocol/nbt.ts'
import { joined } from '../../test/support/fake.ts'
import { iconsOf, itemView } from '../server/items.ts'

const icons = iconsOf({
  stick: { texture: 'items/stick' },
  bed: { texture: 'items/bed_white', variants: { 14: 'items/bed_red' } },
  leather_helmet: { texture: 'items/helmet', overlay: 'items/helmet_overlay', tint: { base: '#a06540' }, auxIcons: { 3: { texture: 'items/helmet', tint: { base: '#0000ff' } } } },
  lost: { texture: 'items/nowhere' }
}, { 'items/stick': 'a.png', 'items/bed_white': 'b.png', 'items/bed_red': 'c.png', 'items/helmet': 'd.png', 'items/helmet_overlay': 'e.png' })

test('an item has the picture of its kind, in its colour', () => {
  assert.deepEqual(icons('stick'), [{ url: '/textures/a.png' }])
  assert.deepEqual([icons('bed'), icons('bed', 14)], [[{ url: '/textures/b.png' }], [{ url: '/textures/c.png' }]])
  assert.deepEqual(icons('leather_helmet'), [{ url: '/textures/d.png', tint: '#a06540' }, { url: '/textures/e.png' }])
  assert.deepEqual(icons('leather_helmet', 3), [{ url: '/textures/d.png', tint: '#0000ff' }])
  assert.deepEqual([icons('lost'), icons('unknown')], [[], []])
})

test('an item says how worn it is, and that it is enchanted', () => {
  const { client } = joined(), item = { name: 'iron_sword', count: 1, metadata: 0, stackId: 1 }, most = client.state.globals.items.durability('iron_sword')!
  assert.equal(itemView(client, icons, undefined), null)
  assert.deepEqual(itemView(client, icons, { ...item, name: 'stick', count: 3 }), { name: 'stick', label: 'Stick', count: 3, icon: icons('stick') })
  assert.equal(itemView(client, icons, item)?.left, undefined)
  assert.equal(itemView(client, icons, { ...item, nbt: root({ display: compound({ Name: string('Sting') }) }) })?.label, 'Sting')
  const worn = itemView(client, icons, { ...item, nbt: root({ Damage: int(most / 2), ench: { type: 'list', value: { type: 'compound', value: [] } } }) })
  assert.deepEqual([worn?.left, worn?.enchanted], [0.5, true])
})
