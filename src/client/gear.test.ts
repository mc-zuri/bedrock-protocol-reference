import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PlayerSlot } from '../protocol/enums.ts'
import { OFFHAND, own, type Place } from '../state/inventory.ts'
import { playing } from '../../test/support/fake.ts'

/** A player with these items in a world where the inventory opens. */
function having (items: Array<[Place, string, number]>) {
  const all = playing(undefined, items.map(([place, name, count]) => [place, { name, count }])), { connection, client } = all, send = client.send.bind(client)
  client.send = (name, params) => {
    send(name, params)
    if (name === 'interact' && 'action_id' in params && params.action_id === 'open_inventory') queueMicrotask(() => { connection.receive('container_open', { window_id: 1, window_type: 'inventory', coordinates: { x: 0, y: 0, z: 0 }, runtime_entity_id: 1n }) })
  }
  return { ...all, inventory: client.inventory, player: client.player, selected: () => client.state.player.selected }
}
const HEAD: Place = { container: 'armor', slot: 0 }

test('equip: the slot of the hotbar that has it, an empty one, or the hand', async () => {
  const { player, client, selected, sent, at } = having([[own(0), 'stick', 1], [own(3), 'diamond', 2], [own(20), 'planks', 4], [own(21), 'iron_sword', 1]])
  await player.equip('diamond')
  assert.deepEqual([selected(), sent()], [3, []])
  await player.equip('planks')
  assert.deepEqual([selected(), at(own(1)), at(own(20))], [1, '4 planks', undefined])
  client.internals.interaction.select(8)
  await player.equip('iron_sword')
  assert.deepEqual([selected(), at(own(8))], [8, '1 iron_sword'])
  await assert.rejects(player.equip('apple'), /apple/)
})

test('equip: with a full hotbar what the hand has goes where the item was', async () => {
  const { player, selected, at } = having([...Array.from({ length: 9 }, (_, slot): [Place, string, number] => [own(slot as PlayerSlot), 'stick', slot + 1]), [own(20), 'diamond', 1]])
  await player.equip('diamond')
  assert.deepEqual([selected(), at(own(0)), at(own(20))], [0, '1 diamond', '1 stick'])
})

test('equip and unequip: the off hand and armor', async () => {
  const { player, at } = having([[own(0), 'shield', 1], [own(1), 'iron_helmet', 1], [own(2), 'diamond_helmet', 1]])
  await player.equip('shield', 'offhand')
  await player.equip('iron_helmet', 'head')
  await player.equip('diamond_helmet', 'head')
  assert.deepEqual([OFFHAND, HEAD, own(0), own(1), own(2)].map(at), ['1 shield', '1 diamond_helmet', undefined, undefined, '1 iron_helmet'])
  assert.deepEqual([(await player.unequip('head'))?.place, await player.unequip('head'), (await player.unequip())?.place], [own(0), undefined, own(1)])
  assert.deepEqual([at(HEAD), at(own(0)), at(own(1))], [undefined, undefined, '1 diamond_helmet'])
})

test('toss: so many of an item, from more than one stack, or all of them', async () => {
  const { inventory, player } = having([[own(0), 'stick', 10], [own(5), 'stick', 4], [own(6), 'diamond', 3]])
  await player.toss('stick', 2)
  assert.equal(inventory.count('stick'), 12)
  await player.toss('stick', 10)
  assert.deepEqual([inventory.count('stick'), inventory.count('diamond')], [2, 3])
  await player.toss('diamond')
  assert.equal(inventory.count('diamond'), 0)
  await assert.rejects(player.toss('stick', 3), /has 2 stick, not 3/)
  await assert.rejects(player.toss(({ name }) => name === 'diamond'), /has 0 such item, not any/)
})

test('an open chest stays open: it serves for the hand, and not for armor', async () => {
  const { connection, client, state, at } = playing('container', [[own(0), { name: 'stick', count: 5 }], [own(20), { name: 'iron_helmet', count: 1 }]])
  const { window } = state.screen
  await client.player.equip('iron_helmet')
  await client.player.toss('stick', 2)
  await assert.rejects(client.player.equip('iron_helmet', 'head'), /Close the screen container first: it has no slot for the head/)
  assert.deepEqual([state.screen.window, state.player.selected, at(own(1)), at(own(0))], [window, 1, '1 iron_helmet', '3 stick'])
  assert.ok(!connection.names().includes('container_close'))
  window!.type = 'workbench'
  await client.player.equip('iron_helmet', 'head')
  assert.deepEqual([at(HEAD), state.screen.window], ['1 iron_helmet', window])
})

test('two at once go one after the other', async () => {
  const { player, connection, at } = having([[own(20), 'planks', 4], [own(21), 'iron_helmet', 1], [own(0), 'stick', 5]])
  await Promise.all([player.equip('planks'), player.equip('iron_helmet', 'head'), player.toss('stick')])
  assert.deepEqual([at(own(1)), at(HEAD), at(own(0))], ['4 planks', '1 iron_helmet', undefined])
  assert.equal(connection.names().filter(name => name === 'container_close').length, 3)
})
