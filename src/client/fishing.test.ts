import assert from 'node:assert/strict'
import { test } from 'node:test'
import { entityOf, joined } from '../../test/support/fake.ts'
import { int, root } from '../protocol/nbt.ts'

function fisher () {
  const { connection, clock, client } = joined('1.21.42', {}, ['fishing_rod', 'cod'])
  connection.emit('spawn')
  client.state.inventory.apply([['inventory 0', { name: 'fishing_rod', count: 1, metadata: 0, stackId: 5 }]])
  const hook = (id: bigint, owner: bigint) => {
    connection.receive('add_entity', { unique_id: id, runtime_id: id, entity_type: 'minecraft:fishing_hook', position: { x: 5, y: 100, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, pitch: 0, yaw: 0, head_yaw: 0, attributes: [], metadata: [{ key: 'owner_eid', type: 'long', value: owner }] })
  }
  const bite = (id: bigint) => { connection.receive('entity_event', { runtime_entity_id: id, event_id: 'fish_hook_hook', data: 0 }) }
  const lands = (id: bigint, x: number, more: object = { is_from_fishing: true }) => {
    connection.receive('add_item_entity', { runtime_entity_id: id, entity_id_self: id, item: { network_id: 1001, count: 1, metadata: 0, has_stack_id: 0, block_runtime_id: 0, extra: { has_nbt: 0, can_place_on: [], can_destroy: [] } }, position: { x, y: 100, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, metadata: [], ...more })
  }
  const gone = (id: bigint) => { connection.receive('remove_entity', { entity_id_self: id }) }
  const uses = () => connection.sent.flatMap(({ name, params }) => name === 'inventory_transaction' ? [params.transaction.transaction_type] : [])
  return { connection, clock, client, hook, bite, lands, gone, uses }
}

test('fishing: the rod is used again when a fish pulls at the own hook, and what comes out near it is the catch', async () => {
  const { clock, client, hook, bite, lands, gone, uses } = fisher(), fishing = client.player.fish()
  await clock.tick(3)
  hook(8n, 77n)
  hook(9n, client.state.player.uniqueId)
  bite(8n)
  await clock.tick()
  assert.deepEqual(uses(), ['item_use', 'item_release'])
  bite(9n)
  await clock.tick(3)
  assert.deepEqual(uses(), ['item_use', 'item_release', 'item_use', 'item_release'])
  lands(20n, 5, { is_from_fishing: false })
  lands(21n, 30)
  lands(22n, 5)
  gone(9n)
  await clock.tick()
  assert.equal((await fishing)?.name, 'cod')
})

test('the server ends the use of the rod itself, and has the hook in it', async () => {
  const { connection, clock, client, hook, bite, gone, uses } = fisher(), fishing = client.player.fish(), { inventory, player } = client.state
  assert.equal(player.using?.item.name, 'fishing_rod')
  connection.receive('completed_using_item', { used_item_id: 1, use_method: 'consume' })
  hook(9n, player.uniqueId)
  await clock.tick(3)
  assert.deepEqual(uses(), ['item_use'])
  const rod = inventory.slots.get('inventory 0')!
  inventory.apply([['inventory 0', { ...rod, nbt: root({ Damage: int(0), FishingHookId: { type: 'long', value: [0, 9] } }) }]])
  bite(9n)
  await clock.tick()
  assert.deepEqual(inventory.slots.get('inventory 0')?.nbt?.value, { Damage: int(0) })
  gone(9n)
  await clock.tick(14)
  assert.equal(await fishing, undefined)
})

test('until 1.20.0 the cast is heard before the player, and not the hook that comes back', () => {
  const { connection, client } = joined('1.19.80', {}, ['fishing_rod'])
  connection.emit('spawn')
  client.state.inventory.apply([['inventory 0', { name: 'fishing_rod', count: 1, metadata: 0, stackId: 5 }]])
  const { player: { position: { x, y, z }, uniqueId }, entities } = client.state, sounds = () => connection.sent.flatMap(({ name, params }) => name === 'level_sound_event' ? [[params.sound_id, params.position]] : [])
  client.internals.interaction.useItem()
  assert.deepEqual(sounds(), [['Throw', { x, y: y - 0.3, z: z + 0.15 }]])
  entities.set(9n, entityOf('fishing_hook', 9n, { metadata: new Map([['owner_eid', uniqueId]]) }))
  client.internals.interaction.useItem()
  assert.equal(sounds().length, 1)
})

test('a fish that gets away, a hook that is gone, and what cannot be', async () => {
  const { clock, client, hook, bite, gone } = fisher(), own = client.state.player.uniqueId, settle = () => clock.tick(3)
  hook(8n, own)
  await assert.rejects(client.player.fish(), /fishes already/)
  gone(8n)
  const away = client.player.fish()
  hook(9n, own)
  await settle()
  bite(9n)
  await settle()
  gone(9n)
  await settle()
  await clock.tick(11)
  assert.equal(await away, undefined)
  const lost = client.player.fish()
  hook(10n, own)
  await settle()
  gone(10n)
  await assert.rejects(lost, /hook is gone/)
  client.internals.interaction.select(3)
  await assert.rejects(client.player.fish(), /no fishing rod/)
})
