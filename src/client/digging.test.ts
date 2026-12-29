import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PlayerSlot } from '../protocol/enums.ts'
import { compounds, int, root, short } from '../protocol/nbt.ts'
import { own, slotKey } from '../state/inventory.ts'
import { setBlock } from '../state/world.ts'
import { AT, digging } from '../../test/support/digging.ts'
import { itemStates } from '../../test/support/fake.ts'

const EFFICIENCY = root({ ench: compounds([{ id: short(15), lvl: short(5) }]) })

test('dig: for as long as it takes, and the server breaks the block', async () => {
  const { clock, client, said, update, dirt } = digging('1.21.42', { server_authoritative_block_breaking: true })
  dirt()
  assert.deepEqual([client.player.digTime(AT), client.player.canDig(AT)], [3, false])
  const done = client.player.dig(AT)
  await clock.tick(2)
  assert.deepEqual(said(), ['start_break'])
  await clock.tick(2)
  assert.deepEqual(said(), ['start_break', 'continue_break+predict_break', 'abort_break'])
  update(AT, 'air')
  await clock.tick()
  await done
  assert.equal(client.state.player.digging, undefined)
})

test('dig: a tool wears, and the hand is said when the server has answered', async () => {
  const { connection, clock, client, holds } = digging('1.26.70', { server_authoritative_block_breaking: true })
  holds('iron_pickaxe')
  await clock.tick()
  connection.sent.length = 0
  const done = client.player.dig(AT)
  await clock.tick(8)
  const inputs = connection.sent.flatMap(({ name, params }) => name === 'player_auth_input' && 'item_stack_request' in params ? [params] : [])
  assert.deepEqual(inputs.map(({ item_stack_request: request }) => request?.actions), [[{ type_id: 'mine_block', legacy_type_id: 11, hotbar_slot: 0, predicted_durability: 1, network_id: 5 }]])
  assert.equal(connection.names().includes('mob_equipment'), false)
  connection.receive('item_stack_response', { responses: [{ status: 'ok', request_id: inputs[0]!.item_stack_request!.request_id, containers: [{ slot_type: { container_id: 'hotbar' }, slots: [{ slot: 0, hotbar_slot: 0, count: 1, item_stack_id: 5, custom_name: '', filtered_custom_name: '', durability_correction: 1 }] }] }] })
  connection.receive('update_block', { position: AT, coordinates: AT, block_runtime_id: client.state.globals.registry.blocksByName['air']!.defaultState! })
  await clock.tick()
  await done
  assert.deepEqual([connection.names().includes('mob_equipment'), client.state.inventory.slots.get('inventory 0')?.nbt?.value['Damage']], [true, int(1)])
})

test('dig: the client breaks the block when the server leaves it to the client', async () => {
  for (const [version, expected] of [
    ['1.18.0', ['start_break+crack_break', 'crack_break', 'stop_break+crack_break+transaction', 'abort_break']],
    ['1.16.201', ['start_break', 'continue_break', 'continue_break', 'continue_break', 'stop_break', 'continue_break', 'transaction', 'abort_break']]
  ] as const) {
    const { clock, client, said, update, dirt } = digging(version)
    dirt()
    const done = client.player.dig(AT)
    await clock.tick(6)
    assert.deepEqual(said(), expected, version)
    update(AT, 'air')
    await clock.tick()
    await done
  }
})

test('dig: a client that breaks blocks itself says how the tool wears, with the tool as it was', async () => {
  const damage = (item: unknown) => (item as { extra?: { nbt?: { nbt: { value: { Damage: unknown } } } }, nbt?: { nbt: { value: { Damage: unknown } } } }).extra?.nbt?.nbt.value.Damage ?? (item as { nbt?: { nbt: { value: { Damage: unknown } } } }).nbt?.nbt.value.Damage
  for (const [version, before, was] of [['1.19.80', true, undefined], ['1.16.201', false, int(0)]] as const) {
    const { connection, clock, client, update, dirt } = digging(version)
    dirt()
    await clock.tick()
    connection.sent.length = 0
    const done = client.player.dig(AT)
    await clock.tick(8)
    update(AT, 'air')
    await clock.tick()
    await done
    const names = connection.names(), at = connection.sent.findIndex(({ name, params }) => name === (before ? 'player_auth_input' : 'inventory_transaction') && 'transaction' in params && params.transaction)
    const { transaction } = connection.sent[at]!.params as { transaction: { actions?: Array<{ old_item: unknown, new_item: unknown }>, inventory_actions?: Array<{ old_item: unknown, new_item: unknown }>, data?: { held_item: unknown }, transaction_data?: { held_item: unknown } } }
    const [change] = transaction.actions ?? transaction.inventory_actions ?? []
    assert.deepEqual([change?.old_item, change?.new_item, (transaction.data ?? transaction.transaction_data)?.held_item].map(damage), [was, int(1), was], version)
    // the hand is said before the input that breaks the block, and in 1.16.201 after it
    assert.equal(names.lastIndexOf('mob_equipment') < at, before, version)
    assert.deepEqual(client.state.inventory.slots.get('inventory 0')?.nbt?.value['Damage'], int(1))
  }
})

test('dig: at once in creative, and it lets go of a block that is gone before', async () => {
  const creative = digging('1.21.60', { server_authoritative_block_breaking: true, player_gamemode: 'creative' })
  const done = creative.client.player.dig(AT)
  await creative.clock.tick()
  creative.update(AT, 'air')
  await creative.clock.tick()
  await done
  assert.deepEqual(creative.said(), ['creative_player_destroy_block', 'start_break+predict_break', 'abort_break'])
  const { clock, client, said, update } = digging('1.21.42', { server_authoritative_block_breaking: true }), gone = client.player.dig(AT)
  await clock.tick(2)
  update(AT, 'air')
  await clock.tick()
  await gone
  await clock.tick()
  assert.deepEqual(said(), ['start_break', 'abort_break'])
})

test('dig: grass breaks at once, and a block that is let go says how much of it is broken', async () => {
  const { connection, clock, client, said, update, holds } = digging('1.21.42', { server_authoritative_block_breaking: true })
  update(AT, 'short_grass')
  await clock.tick()
  const cut = client.player.dig(AT)
  await clock.tick()
  update(AT, 'stone')
  await clock.tick()
  await cut
  assert.deepEqual(said(), ['start_break+predict_break', 'abort_break'])
  holds('wooden_pickaxe')
  const dug = client.player.dig(AT)
  await clock.tick(5)
  update(AT, 'air')
  await clock.tick(2)
  await dug
  const faces = connection.sent.flatMap(({ name, params }) => name === 'player_auth_input' ? (params.block_action ?? []).filter(a => a.action === 'abort_break').map(a => a.face) : [])
  assert.deepEqual(faces, [0, 17])
})

test('dig: nothing there, two at once, and until it is stopped', async () => {
  const { clock, client: { player, state }, said, update } = digging('1.21.42')
  await assert.rejects(player.dig({ ...AT, y: 101 }), /no block at 1 101 2/)
  await assert.rejects(player.dig({ ...AT, x: 100 }), /no block at 100 100 2/)
  assert.equal(player.digTime({ ...AT, x: 100 }), Infinity)
  const stopped = assert.rejects(player.dig(AT), { code: 'cancelled', message: /digging of stone has been stopped/ }), stops = new AbortController(), next = assert.rejects(player.dig(AT, { signal: stops.signal }), { code: 'cancelled' })
  await clock.tick(3)
  player.stopDigging()
  await clock.tick(2)
  await stopped
  assert.equal(said().at(-1), 'abort_break')
  // the next one has begun
  await clock.tick(2)
  assert.equal(state.player.digging?.stage, 'go on')
  const late = assert.rejects(player.dig(AT, { ticks: 1 }), { code: 'timeout' })
  await clock.tick()
  await late
  stops.abort()
  await next
  await clock.tick()
  assert.equal(said().at(-1), 'abort_break')
  state.player.digging = { position: AT, face: 1, stage: 'go on', progress: 0 }
  await assert.rejects(player.dig(AT), { code: 'not_possible', message: /digs already, at 1 100 2/ })
  state.player.digging = undefined
  update(AT, 'bedrock')
  await clock.tick()
  await assert.rejects(player.dig(AT), /Nothing breaks bedrock/)
})

test('dig: a block that only the server knows, and one that breaks in a tick', async () => {
  const { connection, clock, client: { state, player }, said, update, holds } = digging('1.21.42', { server_authoritative_block_breaking: true }), { registry } = state.globals
  const own = 999_999
  registry.blockStatesByStateId[own] = { name: 'own:block', states: {} }
  setBlock(state.world, AT, own)
  assert.equal(player.digTime(AT), Infinity)
  const done = player.dig(AT)
  await clock.tick()
  connection.receive('level_event', { event: 'block_start_break', position: AT, data: 21845 })
  await clock.tick(3)
  update(AT, 'netherrack')
  await clock.tick()
  await done
  state.player.position = { x: 1.5, y: 101.62, z: 4.5 }
  state.player.effects.set(3, { amplifier: 9, duration: 100 })
  holds('golden_pickaxe')
  assert.deepEqual([player.digTime(AT), player.canDig(AT)], [1, true])
  await clock.tick()
  const fast = player.dig(AT)
  await clock.tick()
  update(AT, 'short_grass')
  await clock.tick()
  await fast
  assert.equal(player.digTime(AT), 0)
  assert.deepEqual(said().filter(line => !line.startsWith('abort')), ['start_break', 'continue_break+predict_break', 'start_break+continue_break+predict_break'])
})

test('the best tool for a block: one that gets out what it drops, before one that is faster', async () => {
  const { client, client: { player, state } } = digging('1.21.42'), { inventory, globals: { registry, items } } = state
  const put = (name: string) => { setBlock(state.world, AT, registry.blocksByName[name]?.defaultState ?? 0) }
  const has = (...names: string[]) => {
    items.register(itemStates(names))
    inventory.slots.clear()
    inventory.apply(names.map((name, slot) => [slotKey(own(slot as PlayerSlot)), { name, count: 1, metadata: 0, stackId: 5 + slot, ...(name === 'golden_pickaxe' && { nbt: EFFICIENCY }) }]))
  }
  has('stick', 'iron_shovel', 'stone_pickaxe', 'golden_pickaxe')
  assert.deepEqual([(await player.equipBestTool(AT))?.name, player.selected], ['golden_pickaxe', 3])
  put('iron_ore')
  assert.deepEqual([(await player.equipBestTool(AT))?.name, player.selected], ['stone_pickaxe', 2])
  put('dirt')
  assert.equal((await player.equipBestTool(AT))?.name, 'iron_shovel')
  // what is in the hand stays there when nothing is better
  state.player.selected = 0
  for (const name of ['wool', 'white_wool', 'bedrock', 'short_grass'].filter(name => registry.blocksByName[name])) {
    put(name)
    assert.deepEqual([(await player.equipBestTool(AT))?.name, player.selected], ['stick', 0], name)
  }
  registry.blockStatesByStateId[999_999] = { name: 'own:block', states: {} } // only the server knows it
  setBlock(state.world, AT, 999_999)
  assert.equal((await player.equipBestTool(AT))?.name, 'stick')
  put('air')
  await assert.rejects(player.equipBestTool(AT), { code: 'not_possible', message: /no block at/ })
  await assert.rejects(player.equipBestTool({ x: 500, y: 100, z: 0 }), /no block at/)
  assert.equal(client.closed, undefined)
})
