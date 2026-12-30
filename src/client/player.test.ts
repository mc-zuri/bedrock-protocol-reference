import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joined } from '../../test/support/fake.ts'
import { AT, digging } from '../../test/support/digging.ts'
import { OFFHAND, own, slotKey } from '../state/inventory.ts'

test('how the player is, by the attributes and the metadata', () => {
  const { client: { player: status, state: { player } } } = joined(), all = () => [status.health, status.absorption, status.food, status.saturation, status.level, status.experience, status.air, status.maxAir, status.isDead, status.effects.size]
  assert.deepEqual([status.position.x, status.position.y.toFixed(3)], [0.5, '100.000'])
  assert.deepEqual(all(), [...Array<undefined>(8).fill(undefined), false, 0])
  for (const [i, name] of ['health', 'absorption', 'player.hunger', 'player.saturation', 'player.level', 'player.experience'].entries()) player.attributes.set(`minecraft:${name}`, i + 1)
  player.metadata.set('air', 290).set('max_airdata_max_air', 300)
  player.dead = 'dead'
  player.effects.set(1, { amplifier: 0, duration: 20 })
  assert.deepEqual(all(), [1, 2, 3, 4, 5, 6, 290, 300, true, 1])
})

test('what it holds and wears', () => {
  const { client: { player, state: { inventory } } } = joined('1.21.42', {}, ['iron_boots', 'shield'])
  assert.deepEqual([player.selected, Object.keys(player.equipment)], [0, ['mainhand']])
  const at = (name: string) => ({ name, count: 1, metadata: 0, stackId: 9 })
  inventory.apply([[slotKey(own(0)), undefined], [slotKey(OFFHAND), at('shield')], ['armor 3', at('iron_boots')]])
  assert.deepEqual(player.equipment, { offhand: at('shield'), feet: at('iron_boots') })
})

test('what it does is what the hand does', () => {
  const { client, client: { player, internals: { interaction }, input } } = joined(), done: unknown[] = []
  for (const name of ['select', 'clickBlock', 'clickEntity', 'attack', 'useItem', 'releaseItem', 'wake'] as const) interaction[name] = (...args: unknown[]) => { done.push([name, ...args]) }
  input.lookAt = point => { done.push(['lookAt', point]) }
  player.lookAt(AT)
  player.select(3)
  player.clickBlock(AT, 2)
  player.clickEntity(5n)
  player.attack(6n)
  player.useItem()
  player.releaseItem()
  player.wake()
  assert.deepEqual(done, [['lookAt', AT], ['select', 3], ['clickBlock', AT, 2, { held: false }], ['clickEntity', 5n], ['attack', 6n], ['useItem', { held: false }], ['releaseItem'], ['wake']])
  assert.deepEqual(client.problems, [])
})

test('stopUsing lets go of the key, and of the item when one is in use', () => {
  const { client: { player, state, internals: { interaction } } } = joined(), done: string[] = []
  for (const name of ['release', 'releaseItem'] as const) interaction[name] = () => { done.push(name) }
  player.stopUsing()
  state.player.using = { item: { name: 'bow', count: 1, metadata: 0, stackId: 1 }, since: 0n } as NonNullable<typeof state.player.using>
  player.stopUsing()
  assert.deepEqual(done, ['release', 'release', 'releaseItem'])
})

test('place: at the face that was clicked, or where grass gives way', async () => {
  for (const [face, at] of [[1, { x: 1, y: 101, z: 2 }], [4, { x: 0, y: 100, z: 2 }], [1, AT]] as const) {
    const { connection, clock, client, update } = digging('1.21.42')
    const placed = client.player.place(AT, { face })
    assert.ok(connection.names().includes('inventory_transaction'))
    update(at, 'dirt')
    await clock.tick()
    assert.deepEqual([await placed, client.world.blockAt(at)?.name], [at, 'dirt'])
  }
})

test('consume: until the server has used up what is eaten or drunk', async () => {
  const { connection, clock, client, client: { state: { inventory, player } } } = joined('1.21.42', {}, ['apple', 'potion', 'glass_bottle'])
  connection.emit('spawn')
  const has = (name: string, count: number) => { inventory.apply([['inventory 0', { name, count, metadata: 0, stackId: 1 }]]) }
  has('apple', 2)
  const eaten = client.player.consume()
  await clock.tick(33)
  has('apple', 1)
  await clock.tick()
  await eaten
  has('potion', 1)
  const drunk = client.player.consume()
  await clock.tick(33)
  has('glass_bottle', 1)
  await clock.tick()
  await drunk
  await assert.rejects(client.player.consume(), /nothing to eat or drink/)
  has('apple', 1)
  const full = assert.rejects(client.player.consume(), /apple to be used up/)
  await clock.tick(34 + client.limits.answer)
  await full
  player.gameMode = 'creative'
  const creative = client.player.consume()
  await clock.tick(34)
  await creative
})
