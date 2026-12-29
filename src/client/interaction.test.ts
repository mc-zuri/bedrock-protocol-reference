import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { SwingSource } from '../protocol/codecs/animate.ts'
import { BlockFace } from '../protocol/enums.ts'
import { compounds, root, short } from '../protocol/nbt.ts'
import type { NBT } from '../protocol/packets.ts'
import { OFFHAND, own, slotKey } from '../state/inventory.ts'
import { columnAt, setBlock } from '../state/world.ts'
import { entityOf, joined } from '../../test/support/fake.ts'

test('the item in the hand: another one is taken, and used', () => {
  const { connection, client } = joined()
  client.interaction.select(4)
  client.interaction.useItem()
  assert.deepEqual([client.state.player.selected, connection.names()], [4, ['interact', 'mob_equipment', 'inventory_transaction']])
})

test('the server hears of the hand only when it is another item', async () => {
  const { connection, clock, client } = joined(), told = () => connection.names().filter(name => name === 'mob_equipment').length
  connection.emit('spawn')
  await clock.tick(3)
  assert.equal(told(), 1)
  client.interaction.select(0)
  assert.equal(told(), 1)
  client.interaction.select(3)
  await clock.tick()
  assert.equal(told(), 2)
  client.state.inventory.apply([['inventory 3', { name: 'diamond', count: 1, metadata: 0, stackId: 9 }]])
  await clock.tick(2)
  assert.equal(told(), 3)
})

test('a stack that grows is the same item: the client does not look away for it', async () => {
  const { connection, clock, client } = joined()
  connection.emit('spawn')
  await clock.tick()
  connection.sent.length = 0
  client.state.inventory.apply([['inventory 0', { name: 'stick', count: 11, metadata: 0, stackId: 7 }]])
  await clock.tick()
  assert.deepEqual(connection.names(), ['mob_equipment', 'player_auth_input'])
})

test('what a click does to the hand is said when the server has answered, and until 1.19.0 an input later', async () => {
  for (const [version, later] of [['1.21.42', 0], ['1.18.30', 1]] as const) {
    const { connection, clock, client } = joined(version), told = () => connection.names().includes('mob_equipment')
    connection.emit('spawn')
    await clock.tick(2)
    connection.sent.length = 0
    client.pointer.click(own(0))
    await clock.tick(2)
    assert.equal(told(), false)
    connection.receive('item_stack_response', { responses: [{ status: 'ok', request_id: -1, containers: [{ slot_type: { container_id: 'cursor' }, container_id: 'cursor', slots: [{ slot: 0, count: 10, item_stack_id: 7, custom_name: '', durability_correction: 0 }] }] }] })
    assert.equal(told(), later === 0, version)
    await clock.tick()
    assert.equal(told(), true, version)
  }
})

test('lookAt updates rotation without sending mid-tick player_auth_input; clickBlock uses vanilla sequence', async () => {
  const { connection, clock, client } = joined('1.21.42')
  connection.emit('spawn')
  connection.sent.length = 0
  client.interaction.lookAt({ x: 0.5, y: 101.62, z: 9 })
  assert.deepEqual([client.state.player.rotation.yaw + 0, client.state.player.tick, connection.names()], [0, 0n, []])
  await clock.tick()
  assert.deepEqual([client.state.player.tick, connection.names()], [1n, ['interact', 'mob_equipment', 'player_auth_input']])

  connection.sent.length = 0
  client.interaction.clickBlock({ x: 1, y: 100, z: 2 }, BlockFace.Up, { source: SwingSource.Build })
  assert.deepEqual(connection.names(), ['player_action', 'animate', 'inventory_transaction'])
  await clock.tick()
  assert.deepEqual(connection.names().slice(3), ['player_auth_input']) // the key is down for one tick
  await clock.tick()
  assert.deepEqual(connection.names().slice(4), ['player_action', 'player_auth_input'])
})

test('who eats says it in the next input, and may stop', async () => {
  const { connection, clock, client } = joined('1.26.70', {}, ['apple'])
  connection.emit('spawn')
  client.state.inventory.apply([['inventory 0', { name: 'apple', count: 2, metadata: 0, stackId: 1 }]])
  const starts = async () => { connection.sent.length = 0; await clock.tick(); const [input] = connection.sent.flatMap(p => p.name === 'player_auth_input' ? [p.params.input_data] : []); return Array.isArray(input) && input.includes('start_using_item') }
  client.interaction.useItem()
  assert.deepEqual([await starts(), await starts(), client.state.player.using?.item.name], [true, false, 'apple'])
  connection.sent.length = 0
  client.interaction.releaseItem()
  const [released] = connection.sent
  assert.ok(released?.name === 'inventory_transaction')
  assert.deepEqual([released.params.transaction.transaction_type, client.state.player.using], ['item_release', undefined])
  // the key goes up before the input
  client.interaction.useItem()
  client.interaction.releaseItem()
  assert.deepEqual([await starts(), await starts(), client.state.player.using], [true, false, undefined])
})

test('a rocket in the air, and a trident with Riptide that is held for long enough', async () => {
  const { connection, client } = joined(undefined, {}, ['firework_rocket', 'trident']), { player, inventory } = client.state
  const use = (name: string, nbt?: NBT) => { inventory.apply([['inventory 0', { name, count: 1, metadata: 0, stackId: 1, ...(nbt && { nbt }) }]]); client.interaction.useItem() }
  use('firework_rocket')
  assert.equal(player.rocket, false, 'on the ground')
  player.flags.gliding = true
  connection.sent.length = 0
  use('firework_rocket')
  assert.deepEqual([player.rocket, connection.names()], [true, ['animate', 'inventory_transaction']])
  const thrown = (ticks: bigint) => { player.riptide = 0; use('trident', root({ ench: compounds([{ id: short(30), lvl: short(3) }]) })); player.tick += ticks; client.interaction.releaseItem(); return player.riptide }
  assert.deepEqual([thrown(9n), thrown(10n)], [0, 3])
})

test('before 1.21.50 it says that the spin starts, in water', () => {
  for (const [version, inWater, says] of [['1.20.80', true, true], ['1.20.80', false, false], ['1.21.50', true, false]] as const) {
    const { connection, client } = joined(version, {}, ['trident']), { player, inventory } = client.state
    inventory.apply([['inventory 0', { name: 'trident', count: 1, metadata: 0, stackId: 1, nbt: root({ ench: compounds([{ id: short(30), lvl: short(3) }]) }) }]])
    client.interaction.useItem()
    player.tick += 10n
    player.inWater = inWater
    connection.sent.length = 0
    client.interaction.releaseItem()
    assert.deepEqual(connection.names(), [...(says ? ['player_action'] : []), 'inventory_transaction'], version)
  }
})

test('armor that the player puts on sounds on 1.19.80: boots at the feet, the rest over them', () => {
  const sounds = (version: string, name: string) => {
    const { connection, client } = joined(version, {}, [name]), { player, inventory } = client.state
    inventory.apply([['inventory 0', { name, count: 1, metadata: 0, stackId: 1 }]])
    player.position = { x: 0.5, y: 13.62001, z: 0.5 }
    player.middle = { x: 0.5, y: 12.9, z: 0.5 }
    connection.sent.length = 0
    client.interaction.useItem()
    return connection.sent.flatMap(({ name: packet, params }) => packet === 'level_sound_event' && 'sound_id' in params ? [params.sound_id, params.position.y] : [])
  }
  assert.deepEqual([sounds('1.19.80', 'diamond_boots'), sounds('1.19.80', 'elytra'), sounds('1.19.80', 'netherite_helmet'), sounds('1.20.80', 'elytra')],
    [['ArmorEquipDiamond', 12], ['ArmorEquipElytra', 12.9], ['ArmorEquipGeneric', 12.9], []])
})

/** A client that stands on stone and looks down at it, with this in its first slot. */
function aiming (version: string, item: string, count = 2, more: string[] = []) {
  const { connection, clock, client } = joined(version, {}, [item, ...more]), { state } = client
  columnAt(state.world, 0, 0)
  setBlock(state.world, { x: 0, y: 99, z: 0 }, state.globals.registry.blocksByName['stone']!.defaultState!)
  state.inventory.apply([['inventory 0', { name: item, count, metadata: 0, stackId: 1, ...(item === 'stone' && { blockId: 1 }) }]])
  state.input.camera.pitch = 90
  connection.emit('spawn')
  connection.sent.length = 0
  const transactions = () => connection.sent.flatMap(p => p.name === 'inventory_transaction' && typeof p.params.transaction.transaction_data === 'object' && 'action_type' in p.params.transaction.transaction_data ? [p.params.transaction.transaction_data.action_type] : [])
  return { connection, clock, client, state, transactions }
}

test('a block that is placed is gone from the hand, and until 1.26.60 the key is used in the air too', () => {
  for (const [version, clicks] of [['1.26.60', ['click_block', 'click_air']], ['1.26.70', ['click_block']]] as const) {
    const { client, state, transactions } = aiming(version, 'stone'), last = state.requests.lastLegacy
    state.player.position = { x: 0.5, y: 101.62001, z: 3.5 }
    client.interaction.clickBlock({ x: 0, y: 99, z: 0 })
    assert.deepEqual([transactions(), state.inventory.at(own(0))?.count, state.requests.lastLegacy], [clicks, 1, last - 2], version)
  }
})

test('nothing of the hand is used up on a block that is not known: it may open', () => {
  const { client, state, transactions } = aiming('1.26.70', 'stone')
  client.interaction.clickBlock({ x: 1000, y: 99, z: 1000 }, BlockFace.West)
  assert.deepEqual([transactions(), state.inventory.at(own(0))?.count], [['click_block'], 2])
})

test('no block is placed where the player is: the click fails, and the key is used in the air', () => {
  for (const version of ['1.18.30', '1.26.70']) {
    const { connection, client, state, transactions } = aiming(version, 'stone')
    state.player.position = { x: 0.5, y: 101.62001, z: 0.5 }
    client.interaction.clickBlock({ x: 0, y: 99, z: 0 })
    assert.deepEqual([connection.names(), transactions(), state.inventory.at(own(0))?.count], [['inventory_transaction', 'inventory_transaction'], ['click_block', 'click_air'], 2], version)
  }
})

test('what is thrown is tried on the block under the crosshair first', () => {
  const { connection, client, state, transactions } = aiming('1.26.70', 'snowball', 1), last = state.requests.lastLegacy
  client.interaction.useItem()
  assert.deepEqual([connection.names(), transactions(), state.inventory.at(own(0)), state.requests.lastLegacy], [['inventory_transaction', 'animate', 'inventory_transaction'], ['click_block', 'click_air'], undefined, last])
})

test('one of the hand is thrown away, or all, or nothing', () => {
  const { connection, client, state } = aiming('1.26.70', 'stick', 3), count = () => state.inventory.at(own(0))?.count
  client.interaction.drop()
  assert.deepEqual([connection.names(), count()], [['animate', 'inventory_transaction'], 2])
  client.interaction.drop(true)
  assert.equal(count(), undefined)
  connection.sent.length = 0
  client.interaction.drop()
  assert.deepEqual(connection.names(), [])
})

test('the off hand is said once when it has changed', async () => {
  const { connection, clock, client } = aiming('1.26.70', 'stick')
  await clock.tick()
  connection.sent.length = 0
  client.state.inventory.apply([[slotKey(OFFHAND), { name: 'shield', count: 1, metadata: 0, stackId: 5 }]])
  client.state.globals.items.register([{ name: 'minecraft:shield', runtime_id: 1100 }])
  await clock.tick(2)
  assert.deepEqual(connection.sent.flatMap(p => p.name === 'mob_equipment' ? [p.params.window_id] : []), ['offhand'])
})

test('the player points at an entity where the physics engine shows it, not where the server has it', async () => {
  const { connection, clock, client } = joined('1.26.70', { physics: { step: () => undefined, shownAt: id => id === 9n ? { x: 0.5, y: 100, z: 2.5 } : undefined } }), { state } = client
  const box = new Map([['boundingbox_width', 1], ['boundingbox_height', 2]]), far = { x: 0.5, y: 100, z: 40 }
  connection.emit('spawn')
  await clock.tick() // what is in the hand is said first, with the target
  connection.sent.length = 0
  for (const id of [8n, 9n]) state.entities.set(id, entityOf('pig', id, { position: far, start: far, metadata: box }))
  await clock.tick(2)
  assert.deepEqual(connection.sent.flatMap(p => p.name === 'interact' ? [p.params.target_entity_id] : []), [9n])
})

test('an entity that has just come is pointed at before the input when a frame has shown it, and after it otherwise', async () => {
  const said = async (age: number, runtime: object) => {
    let now = 0
    const { connection, clock, client, state } = aiming('1.26.70', 'stick'), position = { x: 0.5, y: 100, z: 2.5 }
    Object.assign(client, { time: () => now })
    state.input.camera.pitch = 0
    await clock.tick(2)
    connection.sent.length = 0
    const metadata = [{ key: 'boundingbox_width', type: 'float', value: 1 }, { key: 'boundingbox_height', type: 'float', value: 2 }]
    connection.emit('packet', { data: { name: 'add_entity', params: { unique_id: 9n, ...runtime, entity_type: 'minecraft:pig', position, velocity: position, pitch: 0, yaw: 0, head_yaw: 0, body_yaw: 0, attributes: [], metadata, properties: { ints: [], floats: [] }, links: [] } } })
    now += age
    await clock.tick()
    return connection.names().filter(name => name === 'interact' || name === 'player_auth_input')
  }
  assert.deepEqual([await said(68, { runtime_id: 9n }), await said(62, { runtime_id: 9n }), await said(68, { runtime_entity_id: 9n })],
    [['interact', 'player_auth_input'], ['player_auth_input', 'interact'], ['interact', 'player_auth_input']])
})

test('an entity under the crosshair is said again when the server says something of it, and clicked where it is pointed at', async () => {
  const { connection, clock, client, state } = aiming('1.26.70', 'stick'), position = { x: 0.5, y: 100, z: 2.5 }
  state.input.camera.pitch = 0
  state.entities.set(9n, entityOf('pig', 9n, { position, start: position, metadata: new Map([['boundingbox_width', 1], ['boundingbox_height', 2]]) }))
  await clock.tick(2)
  const over = () => { const said = connection.sent.flatMap(p => p.name === 'interact' && p.params.action_id === 'mouse_over_entity' ? [p.params.target_entity_id] : []); connection.sent.length = 0; return said }
  assert.equal(over().at(-1), 9n)
  connection.emit('packet', { data: { name: 'set_entity_data', params: { runtime_entity_id: 9n, metadata: [], tick: 0n } } })
  await clock.tick()
  assert.deepEqual(over(), [9n])
  connection.emit('packet', { data: { name: 'set_entity_data', params: { runtime_entity_id: 9n, metadata: [], tick: 0n } } })
  state.input.camera.pitch = 90
  await clock.tick()
  assert.deepEqual(over(), [0n], 'no longer')
  state.input.camera.pitch = 0
  await clock.tick(2)
  assert.deepEqual(over(), [9n])
  client.interaction.clickEntity(9n)
  assert.deepEqual(connection.names(), ['inventory_transaction'])
  client.interaction.select(3)
  assert.deepEqual(over(), [9n])
})

test('what is pointed at is said again when another item comes into the hand, but not when it only wears or is enchanted, unless the player has swapped it', async () => {
  const { connection, clock, state } = aiming('1.26.70', 'iron_helmet'), held = state.inventory.at({ container: 'hotbar', slot: 0 })!
  const hold = async (value: object) => {
    connection.sent.length = 0
    state.inventory.apply([['inventory 0', { ...held, nbt: { type: 'compound', name: '', value } as NonNullable<typeof held.nbt> }]])
    await clock.tick()
    return connection.names().filter(name => name === 'interact' || name === 'mob_equipment')
  }
  const worn = (value: number) => ({ Damage: { type: 'int', value } }), ench = { ench: { type: 'list', value: { type: 'compound', value: [{ id: { type: 'short', value: 0 }, lvl: { type: 'short', value: 1 } }] } } }
  await hold(worn(1))
  assert.deepEqual(await hold(worn(50)), ['mob_equipment'])
  assert.deepEqual(await hold({ ...worn(50), ...ench }), ['mob_equipment'])
  // a stack that the player has put there, as the server has answered
  Object.assign(held, { stackId: 77, request: -3 })
  assert.deepEqual(await hold(worn(9)), ['interact', 'mob_equipment'])
  assert.deepEqual(await hold(worn(10)), ['mob_equipment'])
  Object.assign(held, { stackId: 78, request: -5, count: 3 })
  assert.deepEqual(await hold(worn(10)), ['mob_equipment'])
  state.inventory.apply([['inventory 0', { ...held, name: 'iron_sword' }]])
  connection.sent.length = 0
  await clock.tick()
  assert.deepEqual(connection.names().filter(name => name === 'interact' || name === 'mob_equipment'), ['interact', 'mob_equipment'])
})

test('the arm swings back when the server swings it, where a swing has a source', async () => {
  const { connection, clock } = aiming('1.26.70', 'stick'), swings = async (params: object) => { connection.sent.length = 0; connection.emit('packet', { data: { name: 'animate', params: { action_id: 'swing_arm', data: 0, ...params } } }); await clock.tick(); return connection.names().filter(name => name === 'animate').length }
  assert.deepEqual([await swings({ runtime_entity_id: 1n, swing_source: 'interact' }), await swings({ runtime_entity_id: 1n }), await swings({ runtime_entity_id: 2n, swing_source: 'interact' })], [1, 0, 0])
})

test('before 1.19 a block that opens takes an action besides, and one that is built on does not', () => {
  for (const [block, sent] of [['crafting_table', true], ['stone', false]] as const) {
    const { connection, client, state } = aiming('1.18.30', 'stone'), position = { x: 0, y: 99, z: 0 }
    setBlock(state.world, position, state.globals.registry.blocksByName[block]!.defaultState!)
    client.interaction.clickBlock(position)
    assert.equal(connection.sent.some(({ name, params }) => name === 'player_action' && 'action' in params && params.action === 'interact_block'), sent, block)
  }
})

test('who eats bites every fourth tick, until 1.19.0 a tick later, also with the click that ends it', async () => {
  for (const [version, bites] of [['1.18.30', [8, 12, 16, 20, 24, 28, 32]], ['1.19.10', [7, 11, 15, 19, 23, 27, 31]]] as const) {
    const { connection, clock, client, state } = aiming(version, 'apple'), since = state.player.tick, found: number[] = []
    client.interaction.useItem()
    for (let i = 0; i <= 36; i++) {
      const stop = i === 32 ? client.input.onTick(() => { stop!(); client.interaction.useItem() }) : undefined
      connection.sent.length = 0
      await clock.tick()
      if (i <= 32 && connection.names().includes('entity_event')) found.push(Number(state.player.tick - since) - 1)
    }
    assert.deepEqual(found, bites, version)
  }
})

test('what the off hand has is said until 1.19.0 an input later', async () => {
  for (const [version, later] of [['1.18.30', 2], ['1.19.10', 1]] as const) {
    const { connection, clock, state } = aiming(version, 'stick')
    await clock.tick(2)
    connection.sent.length = 0
    state.inventory.apply([['offhand 0', { name: 'stick', count: 1, metadata: 0, stackId: 5 }]])
    let ticks = 0
    while (!connection.names().includes('mob_equipment')) { await clock.tick(); ticks++ }
    assert.equal(ticks, later, version)
  }
})

test('that the player no longer points at an entity is said once when the hand changes with it', async () => {
  const { connection, clock, state } = aiming('1.26.70', 'stick'), position = { x: 0.5, y: 100, z: 2.5 }
  state.input.camera.pitch = 0
  state.entities.set(9n, entityOf('pig', 9n, { position, start: position, metadata: new Map([['boundingbox_width', 1], ['boundingbox_height', 2]]) }))
  await clock.tick(2)
  connection.sent.length = 0
  state.entities.delete(9n)
  await clock.tick()
  state.inventory.apply([['inventory 0', undefined]])
  await clock.tick()
  assert.deepEqual(connection.names().filter(name => name !== 'player_auth_input'), ['interact', 'mob_equipment'])
})

/** A floor along z, and what the held key clicks when the player stands somewhere on it: the block, the face, and what the client thinks comes of it. */
function holding (version: string, item = 'stone', floor = 'stone') {
  const all = aiming(version, item, 64), { connection, clock, state } = all, idOf = (name: string) => state.globals.registry.blocksByName[name]?.defaultState
  for (let z = 0; z < 8; z++) setBlock(state.world, { x: 0, y: 99, z }, idOf(floor)!)
  state.inventory.apply([['inventory 0', { name: item, count: 64, metadata: 0, stackId: 1, ...(idOf(item) !== undefined && { blockId: idOf(item)! }) }]])
  const at = async (z: number, feet = 100) => {
    state.player.position = { x: 0.5, y: feet + 1.62001, z }
    connection.sent.length = 0
    await clock.tick()
    return connection.sent.flatMap(p => {
      const data = p.name === 'inventory_transaction' && p.params.transaction.transaction_data
      return typeof data === 'object' && 'trigger_type' in data && data.trigger_type === 'simulation_tick' ? [`${Object.values(data.block_position).join(' ')} ${data.face} ${String(data.client_prediction)}`] : []
    })
  }
  return { ...all, at, idOf }
}

test('who holds the use key builds as soon as the cell is free, and on from there', async () => {
  const { at, client, state, connection } = holding('1.26.70')
  Object.assign(state.input.camera, { pitch: 65, yaw: 0 })
  client.interaction.useItem({ held: true })
  const last = state.requests.lastLegacy
  assert.deepEqual([await at(5.9), state.requests.lastLegacy], [['0 99 6 1 failure'], last - 2], 'a try that fails uses an id up')
  assert.deepEqual(await at(5.6), ['0 99 6 1 success'])
  assert.deepEqual([await at(5.45), await at(5.3)], [[], []], 'it rests')
  assert.deepEqual(await at(5.1), ['0 100 6 2 failure'], 'not on the floor, but on the last block')
  assert.deepEqual(await at(4.6), ['0 100 6 2 success'])
  assert.equal(state.inventory.at({ container: 'hotbar', slot: 0 })?.count, 62)
  connection.sent.length = 0
  client.interaction.release()
  assert.deepEqual([connection.names(), await at(3.5)], [['player_action'], []])
})

test('who stands builds every 4 ticks in a line, whose second block comes after 6, and who sneaks every 6', async () => {
  for (const [sneaking, ticks] of [[false, [7, 11, 15, 19]], [true, [7, 13, 19]]] as const) {
    const { client, state, at, idOf } = holding('1.26.70'), built: number[] = []
    Object.assign(state.input.camera, { pitch: 0, yaw: 0 })
    state.player.position = { x: 0.5, y: 101.62001, z: 0.5 }
    setBlock(state.world, { x: 0, y: 101, z: 6 }, idOf('stone')!)
    client.interaction.clickBlock({ x: 0, y: 101, z: 6 }, BlockFace.North, { held: true })
    setBlock(state.world, { x: 0, y: 101, z: 5 }, idOf('stone')!)
    state.player.flags.sneaking = sneaking
    for (let tick = 1; tick < 20; tick++) if ((await at(0.5)).some(click => click.endsWith('success'))) built.push(tick)
    assert.deepEqual(built, ticks)
  }
})

test('with the key held the arm does not start again within 4 ticks, and before 1.20.0 each block says that it is used', async () => {
  for (const version of ['1.19.80', '1.20.0']) {
    const { client, state, connection, at } = holding(version), count = () => state.inventory.at({ container: 'hotbar', slot: 0 })?.count ?? 0
    Object.assign(state.input.camera, { pitch: 65, yaw: 0 })
    client.interaction.useItem({ held: true })
    const built: Array<{ tick: number, swings: boolean, starts: boolean }> = []
    for (let tick = 0; tick < 20; tick++) {
      const before = count()
      await at(6 - tick * 0.3)
      const names = connection.names()
      if (count() < before) built.push({ tick, swings: names.includes('animate'), starts: names.includes('player_action') })
    }
    assert.ok(built.length > 3)
    let swung = -Infinity
    for (const [i, { tick, swings, starts }] of built.entries()) {
      assert.deepEqual([swings, starts], [tick - swung >= 4, i === 0 || version === '1.19.80'], `${version}: ${JSON.stringify(built)}`)
      if (swings) swung = tick
    }
    assert.ok(built.some(({ swings }) => !swings))
  }
})

test('who moves fast builds sooner: in the time for 0.9 of a block, outside creative after 100 ms at the least', async () => {
  const builtBy = async (speed: number, gameMode: 'survival' | 'creative' = 'survival') => {
    const { client, state, at, idOf } = holding('1.26.70'), built: number[] = []
    state.player.gameMode = gameMode
    Object.assign(state.input.camera, { pitch: 0, yaw: 0 })
    state.player.position = { x: 0.5, y: 101.62001, z: 0.5 }
    setBlock(state.world, { x: 0, y: 101, z: 6 }, idOf('stone')!)
    client.interaction.clickBlock({ x: 0, y: 101, z: 6 }, BlockFace.North, { held: true })
    setBlock(state.world, { x: 0, y: 101, z: 5 }, idOf('stone')!)
    for (let tick = 1; tick < 14; tick++) if ((await at(tick % 2 ? 0.5 + speed : 0.5)).some(click => click.endsWith('success'))) built.push(tick)
    return built
  }
  assert.deepEqual([await builtBy(0.1), await builtBy(0.4), await builtBy(1), await builtBy(1, 'creative')], [[7, 11], [8, 10, 12], [8, 9, 11], [8, 9, 10, 12]])
})

test('on 1.19.0 the block that begins a line is named as the clicked one, and later versions name what it is built on', async () => {
  const named = async (version: string) => {
    const { client, state, connection, at } = holding(version), starts: boolean[] = []
    Object.assign(state.input.camera, { pitch: 65, yaw: 0 })
    client.interaction.useItem({ held: true })
    for (let tick = 0; tick < 20; tick++) {
      await at(6 - tick * 0.3)
      for (const { name, params } of connection.sent) {
        if (name === 'player_action' && params.action === 'start_item_use_on') starts.push(isDeepStrictEqual(params.position, params.result_position))
      }
    }
    return starts.slice(0, 4)
  }
  assert.deepEqual([await named('1.19.1'), await named('1.19.10')], [[false, true, false, false], [false, false, false, false]])
})

test('what stops no body is built where the player is', async () => {
  const { client, state, at } = holding('1.26.70', 'torch')
  client.interaction.useItem({ held: true })
  assert.deepEqual([state.input.camera.pitch, await at(0.5)], [90, ['0 99 0 1 success']])
})

test('a line is built on in its way while the crosshair goes through its next cell, and no more after that', async () => {
  const { at, client, state } = holding('1.16.201')
  Object.assign(state.input.camera, { pitch: 65, yaw: 0 })
  state.player.position = { x: 0.5, y: 101.62001, z: 5.6 }
  client.interaction.clickBlock({ x: 0, y: 99, z: 6 }, BlockFace.Up, { held: true })
  state.input.camera.pitch = 65
  const built = async (z: number) => (await at(z)).length
  for (const z of [5.48, 5.36, 5.24, 5.12, 5, 4.88]) assert.equal(await built(z), 0, 'the second one waits 300 ms')
  assert.equal(await built(4.65), 1)
  for (const z of [4.5, 4.35]) assert.equal(await built(z), 0)
  for (const z of [3.2, 3.05, 2.9, 2.75, 2.6]) assert.equal(await built(z), 0, 'the player is too far on')
})

test('a block that the server takes back is built again in its own cell, and before 1.18.0 not until it is there', async () => {
  for (const [version, column] of [['1.19.80', ['0 100 6 1', '0 101 6 1']], ['1.17.40', []]] as const) {
    const { at, client, state, connection, idOf } = holding(version), last = { x: 0, y: 100, z: 6 }
    const tries = async (z: number) => {
      await at(z)
      return connection.sent.flatMap(({ name, params }) => {
        const data = name === 'inventory_transaction' && params.transaction.transaction_data
        return typeof data === 'object' && 'block_position' in data ? [`${Object.values(data.block_position).join(' ')} ${data.face}`] : []
      })
    }
    Object.assign(state.input.camera, { pitch: 65, yaw: 0 })
    client.interaction.useItem({ held: true })
    assert.deepEqual(await tries(5.6), ['0 99 6 1'])
    setBlock(state.world, last, idOf('air')!)
    const said: string[] = []
    for (let i = 1; i <= 10; i++) said.push(...await tries(5.6 - i * 0.2))
    assert.deepEqual(said, column, version)
    client.interaction.release()
    if (column.length) assert.deepEqual(connection.sent.flatMap(({ name, params }) => name === 'player_action' ? [params.position.y] : []).at(-1), 102)
  }
})

test('what the held key has built is said of the hand in that tick, and until 1.19.0 in the next one', async () => {
  const saidAfter = async (version: string) => {
    const { at, client, state, connection } = holding(version)
    Object.assign(state.input.camera, { pitch: 65, yaw: 0 })
    client.interaction.useItem({ held: true })
    const ticks: string[][] = []
    for (let i = 0; i < 3; i++) {
      await at(5.6)
      ticks.push(connection.names().filter(name => name === 'mob_equipment' || name === 'inventory_transaction'))
    }
    const built = ticks.findIndex(names => names.includes('inventory_transaction'))
    return ticks.findIndex((names, i) => i >= built && names.includes('mob_equipment')) - built
  }
  assert.deepEqual([await saidAfter('1.18.30'), await saidAfter('1.19.10')], [1, 0])
})

test('who draws says where the eyes were: a line goes on when it still did a tick before that frame', async () => {
  for (const [eyes, built] of [[undefined, []], [{ x: 0.5, y: 101.62, z: 3.22 }, ['0 100 5 2 success']]] as const) {
    const { at, client, state } = holding('1.26.70')
    Object.assign(state.input.camera, { pitch: 65, yaw: 0 })
    client.interaction.useItem({ held: true })
    const said: string[] = []
    for (let i = 0; i < 9 && said.at(-1) !== '0 100 6 2 success'; i++) said.push(...await at(5.6 - i * 0.2))
    assert.equal(said.at(-1), '0 100 6 2 success')
    // from here the ray does not go through the next cell any more
    assert.deepEqual(await at(3.2), [])
    state.input.camera.eyes = eyes
    assert.deepEqual([await at(3.2), state.input.camera.eyes], [built, undefined])
  }
})

test('nothing is built over what stands in the way of a line', async () => {
  const { at, client, state, idOf } = holding('1.26.70')
  Object.assign(state.input.camera, { pitch: 65, yaw: 0 })
  client.interaction.useItem({ held: true })
  assert.deepEqual(await at(5.6), ['0 99 6 1 success'])
  setBlock(state.world, { x: 0, y: 100, z: 5 }, idOf('dirt')!)
  const said: string[] = []
  for (let i = 1; i <= 6; i++) said.push(...await at(5.6 - i * 0.2))
  assert.deepEqual([new Set(said), client.world.runtimeIdAt({ x: 0, y: 100, z: 5 })], [new Set(['0 100 6 2 failure']), idOf('dirt')])
})

test('the held key does nothing on what opens; without a block in the hand it fails, and not with food', async () => {
  const opens = holding('1.26.70', 'stone', 'crafting_table')
  opens.client.interaction.useItem({ held: true })
  assert.deepEqual(await opens.at(0.5), [])
  for (const [item, clicks] of [['stick', ['0 99 0 1 failure']], ['apple', []]] as const) {
    const { client, at } = holding('1.26.70', item)
    client.interaction.useItem({ held: true })
    assert.deepEqual(await at(0.5), clicks, item)
  }
})

test('who sneaks has room for a block above the head, and who stands has not', async () => {
  for (const [sneaking, said] of [[false, 'failure'], [true, 'success']] as const) {
    const { client, state, at, idOf } = holding('1.26.70')
    setBlock(state.world, { x: 0, y: 103, z: 0 }, idOf('stone')!)
    Object.assign(state.input.camera, { pitch: -90, yaw: 0 })
    state.player.flags.sneaking = sneaking
    client.interaction.useItem({ held: true })
    assert.deepEqual(await at(0.5, 100.4), [`0 103 0 0 ${said}`])
  }
})

test('a sign names the cell that it goes to, as a bed does until 1.20.0, and as a painting it is not used in the air besides', () => {
  for (const [item, cell, version = '1.26.60'] of [['oak_sign', 100], ['painting', 99], ['bed', 99], ['bed', 100, '1.20.0']] as const) {
    const { client, connection, transactions } = aiming(version, item, 1)
    client.interaction.clickBlock({ x: 0, y: 99, z: 0 })
    assert.deepEqual([connection.sent.flatMap(p => p.name === 'player_action' ? [p.params.result_position?.y] : []), transactions()], [[cell], ['click_block']], `${item} ${version}`)
  }
})

test('a bucket takes the water that the crosshair goes through, and names the block behind it', () => {
  const { client, connection, state } = aiming('1.26.70', 'bucket', 1, ['water_bucket']), water = { x: 0, y: 100, z: 0 }
  setBlock(state.world, water, state.globals.registry.blocksByName['water']!.defaultState!)
  client.interaction.clickBlock(water)
  assert.deepEqual(connection.sent.flatMap(p => p.name === 'player_action' ? [p.params.position.y, p.params.result_position?.y] : []), [99, 100])
  assert.equal(state.input.camera.pitch, 90)
  state.input.camera.pitch = -90
  client.interaction.clickBlock(water)
  assert.notEqual(state.input.camera.pitch, -90, 'who looks elsewhere turns to it')
})

test('the middle button asks for the item of the entity under the crosshair, or of the block', async () => {
  const { connection, clock, client, state } = aiming('1.26.70', 'stick')
  const asked = () => connection.sent.splice(0).flatMap(p => p.name === 'block_pick_request' ? [[p.params.y, p.params.add_user_data, p.params.selected_slot]] : p.name === 'entity_pick_request' ? [[p.params.runtime_entity_id, p.params.with_data, p.params.selected_slot]] : [])
  client.interaction.pick()
  assert.deepEqual(asked(), [[99, false, 9]])
  const position = { x: 0.5, y: 100, z: 2.5 }
  state.input.camera.pitch = 0
  state.entities.set(7n, entityOf('pig', -5n, { position, start: position, metadata: new Map([['boundingbox_width', 1], ['boundingbox_height', 2]]) }))
  await clock.tick(2)
  asked()
  client.interaction.pick({ data: true })
  assert.deepEqual(asked(), [[2n ** 64n - 5n, true, 9]], 'the id without a sign')
  state.entities.clear()
  state.input.camera.pitch = -90
  await clock.tick()
  asked()
  client.interaction.pick()
  assert.deepEqual(asked(), [])
})

test('a hit: two swings around it, and where the crosshair is, both by version', async () => {
  for (const [version, order, where] of [['1.21.42', ['animate', 'animate', 'inventory_transaction'], 0], ['1.21.130', ['animate', 'inventory_transaction', 'animate'], 0], ['1.26.70', ['animate', 'inventory_transaction', 'animate'], 1.95]] as const) {
    const { connection, clock, client } = joined(version), { state } = client
    const at = { x: 2.5, y: 101, z: 0.5 }
    const hit = () => {
      connection.sent.length = 0
      client.interaction.attack(9n)
      const [data] = connection.sent.flatMap(({ name, params }) => name === 'inventory_transaction' ? [(params as { transaction: { transaction_data: { click_pos: { x: number } } } }).transaction.transaction_data] : [])
      return [connection.names(), Number(data?.click_pos.x.toFixed(2))]
    }
    state.entities.set(9n, entityOf('pig', 9n, { position: at, metadata: new Map([['boundingbox_width', 0.9], ['boundingbox_height', 0.9]]) }))
    assert.deepEqual(hit(), [order, where && 2.5], `${version}, one that is not looked at`)
    connection.emit('spawn')
    client.interaction.lookAt(at)
    await clock.tick(2)
    assert.deepEqual(hit(), [order, where], version)
  }
})

test('until 1.20.15 a hit is heard from the middle of what is hit', () => {
  const heard = (version: string, metadata: Array<[string, unknown]> = [['boundingbox_height', 0.9]]) => {
    const { connection, client } = joined(version)
    client.state.entities.set(9n, entityOf('pig', 9n, { position: { x: 2.5, y: 101, z: 0.5 }, metadata: new Map(metadata) }))
    connection.sent.length = 0
    for (const id of [9n, 10n]) client.interaction.attack(id)
    return connection.sent.flatMap(({ name, params }, i) => name === 'level_sound_event' ? [[params.sound_id, params.position.y, params.entity_type, connection.sent[i + 1]?.name]] : [])
  }
  assert.deepEqual(heard('1.20.10'), [['AttackStrong', 101.45, 'minecraft:player', 'inventory_transaction']])
  assert.equal(heard('1.20.10', [['boundingbox_height', 0.9], ['scale', 0.5]])[0]?.[1], 101.225, 'a young one')
  assert.deepEqual([heard('1.16.201')[0]?.[0], heard('1.20.10', [])[0]?.[1], heard('1.20.30')], [43, 101, []])
})

test('a player who has just come is looked at a tick later, a painting at once', async () => {
  const { connection, clock, client } = joined(), { state } = client
  connection.emit('spawn')
  await clock.tick(2)
  client.interaction.lookAt({ x: 2.5, y: 101.62, z: 0.5 })
  await clock.tick()
  /** What it looks at in the tick of a packet, or in the next one. */
  const looks = async (name?: 'add_player' | 'add_painting', params = {}) => {
    connection.sent.length = 0
    if (name) connection.receive(name, params)
    else await clock.tick()
    return connection.sent.flatMap(({ name, params }) => name === 'interact' ? [Number(params.target_entity_id ?? params.target_runtime_entity_id)] : [])
  }
  assert.deepEqual(await looks('add_player', { runtime_id: 9n, unique_id: 90n, position: { x: 2.5, y: 100, z: 0.5 }, pitch: 0, yaw: 0, head_yaw: 0, metadata: [{ key: 'boundingbox_width', type: 'float', value: 0.6 }, { key: 'boundingbox_height', type: 'float', value: 1.8 }] }), [0])
  assert.deepEqual(await looks(), [9])
  state.entities.clear()
  await clock.tick()
  assert.deepEqual(await looks('add_painting', { entity_id_self: 80n, runtime_entity_id: 8n, coordinates: { x: 2.5, y: 101.5, z: 0.5 }, direction: 1, title: 'Kebab' }), [8])
})

test('the screen of a villager that is killed closes', async () => {
  const { connection, clock, client } = joined(), { state } = client
  connection.emit('spawn')
  state.entities.set(9n, entityOf('villager_v2', 9n, { uniqueId: 90n }))
  state.entities.set(8n, entityOf('pig', 8n, { uniqueId: 80n }))
  connection.receive('update_trade', { window_id: 6, window_type: 'trading', villager_unique_id: 90n, offers: root({}) })
  await clock.tick()
  const closes = async (id: bigint) => { connection.receive('entity_event', { runtime_entity_id: id, event_id: 'death_animation', data: 0 }); await clock.tick(2); return connection.names().includes('container_close') }
  assert.deepEqual([await closes(8n), await closes(9n)], [false, true])
})

test('consume: until the server has used up what is eaten or drunk', async () => {
  const { connection, clock, client, client: { state: { inventory, player } } } = joined('1.21.42', {}, ['apple', 'potion', 'glass_bottle'])
  connection.emit('spawn')
  const has = (name: string, count: number) => { inventory.apply([['inventory 0', { name, count, metadata: 0, stackId: 1 }]]) }
  has('apple', 2)
  const eaten = client.interaction.consume()
  await clock.tick(33)
  has('apple', 1)
  await clock.tick()
  await eaten
  has('potion', 1)
  const drunk = client.interaction.consume()
  await clock.tick(33)
  has('glass_bottle', 1)
  await clock.tick()
  await drunk
  await assert.rejects(client.interaction.consume(), /nothing to eat or drink/)
  has('apple', 1)
  const full = assert.rejects(client.interaction.consume(), /apple to be used up/)
  await clock.tick(34 + client.limits.answer)
  await full
  player.gameMode = 'creative'
  const creative = client.interaction.consume()
  await clock.tick(34)
  await creative
})
