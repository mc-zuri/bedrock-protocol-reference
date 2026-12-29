import assert from 'node:assert/strict'
import { test } from 'node:test'
import { detailOf, digsByFrame, flagsOf, inputDifferences, labelOf, onlyDigs, packetDifferences, type Sent } from './compare.ts'

const sent = (name: string, bytes = 0, params: unknown = {}): Sent => ({ name, params, bytes: Buffer.from([bytes]) })

test('labelOf: what a packet does', () => {
  assert.equal(labelOf(sent('player_action', 0, { action: 'start_break' })), 'player_action start_break')
  assert.equal(labelOf(sent('interact', 0, { action_id: 'leave_vehicle' })), 'interact leave_vehicle')
  assert.equal(labelOf(sent('inventory_transaction', 0, { transaction: { transaction_type: 'item_use', transaction_data: { action_type: 'click_air' } } })), 'inventory_transaction item_use click_air')
  assert.equal(labelOf(sent('inventory_transaction', 0, { transaction: { transaction_type: 'normal', transaction_data: 'void' } })), 'inventory_transaction normal')
  assert.equal(labelOf(sent('text')), 'text')
})

test('inputDifferences: fields, and flags of both forms', () => {
  assert.deepEqual([...flagsOf({ _value: 3n, up: true, down: false })], ['up'])
  assert.deepEqual(inputDifferences({ tick: 1n, input_data: ['up', 'left'] }, { tick: 1n, input_data: ['up', 'jumping'] }), ['+jumping', '-left'])
  assert.deepEqual(inputDifferences({ delta: { x: 0 } }, { delta: { x: -0 } }), ['delta'])
  assert.deepEqual(inputDifferences({ tick: 1n }, { tick: 1n }), ['the bytes'])
  assert.equal(detailOf({ yaw: 1 }, { yaw: 2 }, ['yaw', 'pitch']), 'yaw: vanilla 1, ours 2')
  assert.equal(detailOf({}, {}, ['+jumping']), '+jumping')
})

test('packetDifferences: each kind once', () => {
  const a = sent('a', 1), b = sent('b', 2)
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [a, b], ours: [a, b] }]), [])
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [a, b], ours: [b, a] }]), ['order of a, b'])
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [a, a], ours: [a] }, { tick: 2n, vanilla: [a], ours: [b] }]), ['missing a', 'extra b'])
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [a], ours: [] }, { tick: 2n, vanilla: [], ours: [a] }]), ['late a'])
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [], ours: [a] }, { tick: 2n, vanilla: [a], ours: [] }]), ['early a'])
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [a], ours: [sent('a', 9)] }]), ['differs a'])
})

test('packetDifferences: what goes with the frames may be some ticks away', () => {
  const aim = sent('client_camera_aim_assist', 1), a = sent('a', 2)
  const sentAt = (tick: bigint) => packetDifferences([{ tick: 1n, vanilla: [aim], ours: [] }, { tick, vanilla: [], ours: [aim] }])
  assert.deepEqual([sentAt(6n), sentAt(7n)], [[], ['late client_camera_aim_assist']])
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [aim, a], ours: [a, aim] }]), [])
})

test('packetDifferences: what goes with the frames may come when the ticks are over', () => {
  const aim = sent('client_camera_aim_assist', 1), a = sent('a', 2)
  const over = (vanilla: Sent, tick: bigint, ours = [vanilla]) => packetDifferences([{ tick: 1n, vanilla: [vanilla], ours: [] }], { tick, ours })
  assert.deepEqual([over(aim, 6n), over(aim, 7n), over(aim, 2n, []), over(a, 2n)], [[], ['missing client_camera_aim_assist'], ['missing client_camera_aim_assist'], ['missing a']])
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [], ours: [] }], { tick: 2n, ours: [aim] }), [])
})

test('digsByFrame: what is said of blocks may be a tick off, and cracks do not count', () => {
  const [start, crack, abort] = ['start_break', 'crack_break', 'abort_break'].map(action => ({ action, position: { x: 1, y: 2, z: 3 } })), at = (vanilla: unknown[][], ours: unknown[][]) => digsByFrame(vanilla.map((actions, i) => ({ tick: BigInt(i), vanilla: actions, ours: ours[i]! })))
  assert.deepEqual([at([[start, abort], []], [[start], [abort]]), at([[start, crack], []], [[start, crack], [crack]])], [true, true])
  assert.deepEqual([at([[start, abort], []], [[start], []]), at([[start, abort], [], []], [[start], [], [abort]]), at([[]], [[start]])], [false, false, false])
  assert.deepEqual([onlyDigs(['+block_action']), onlyDigs(['-block_action', 'block_action', '+item_interact', 'transaction']), onlyDigs(['block_action', 'delta']), onlyDigs([])], [true, true, false, false])
})

test('digsByFrame: who begins a tick earlier has broken a tick more', () => {
  const at = (action: string, tick: bigint, face = 1, x = 1) => ({ tick, one: { action, position: { x, y: 2, z: 3 }, face } })
  const digs = (vanilla: Array<ReturnType<typeof at>>, ours: Array<ReturnType<typeof at>>) => digsByFrame([...vanilla.map(({ tick, one }) => ({ tick, vanilla: [one], ours: [] })), ...ours.map(({ tick, one }) => ({ tick, vanilla: [], ours: [one] }))])
  const theirs = [at('continue_break', 202n), at('abort_break', 214n, 61)]
  const ours = (from: bigint, broken: number, x = 1) => digs(theirs, [at('continue_break', from, 1, x), at('abort_break', 214n, broken, x)])
  assert.deepEqual([ours(201n, 66), ours(203n, 55)], [true, true])
  assert.deepEqual([ours(201n, 61 + 9), ours(201n, 56), ours(202n, 66), ours(201n, 66, 2)], [false, false, false, false])
  assert.equal(digs(theirs, [at('continue_break', 201n)]), false)
})

test('packetDifferences: a splash is as loud but for the last digits', () => {
  const splash = (loud: number, x = 1, id = 'Splash') => sent('level_sound_event', loud % 256, { sound_id: id, position: { x, y: 0, z: 0 }, extra_data: loud })
  const compared = (one: Sent, other: Sent) => packetDifferences([{ tick: 1n, vanilla: [one], ours: [other] }])
  assert.deepEqual(compared(splash(803412), splash(803413)), [])
  for (const other of [splash(803512), splash(803413, 2), splash(803413, 1, 'Land'), sent('level_sound_event')]) assert.deepEqual(compared(splash(803412), other), ['differs level_sound_event'])
  // a cast is heard from a point along the camera
  assert.deepEqual([1.00000003, 1.000001].map(x => compared(splash(1, 1, 'Throw'), { ...splash(2, x, 'Throw'), params: { ...splash(1, x, 'Throw').params as object } })), [[], ['differs level_sound_event']])
})

test('packetDifferences: what only the frames decide does not count', () => {
  const at = (id: number, x = 0) => sent('interact', id * 16 + x, { action_id: 'mouse_over_entity', target_entity_id: id, position: { x: x / 10, y: 0, z: 0 } }), swing = sent('animate', 1, { action_id: 'swing_arm' })
  const compared = (vanilla: Sent[][], ours: Sent[][]) => packetDifferences(vanilla.map((packets, i) => ({ tick: BigInt(i), vanilla: packets, ours: ours[i]! })))
  assert.deepEqual(compared([[at(5)], [at(0)]], [[], []]), []) // gone at once
  assert.deepEqual(compared([[swing, swing, swing]], [[swing]]), [])
  assert.deepEqual(compared([[at(5)], [], [], [at(5)]], [[at(5)], [], [], []]), ['missing interact mouse_over_entity'])
  assert.deepEqual(compared([[at(5)], [], [], [at(5)]], [[at(5)], [], [at(5)], []]), [], 'said again after three ticks, and after two')
  assert.deepEqual(compared([[at(5)], [], [], [], [], [], [at(5)]], [[at(5)], [], [at(5)], [], [], [], []]), ['missing interact mouse_over_entity'], 'six ticks are too many')
  assert.deepEqual(compared([[at(5)], [], []], [[at(6)], [], []]), ['differs interact mouse_over_entity'])
  assert.deepEqual(compared([[at(5)], [], [at(0)]], [[at(5)], [at(0)], []]), [], 'gone within a tick on one side, and a tick later on the other')
  assert.deepEqual(compared([[at(5)], [], [], [at(0)]], [[at(5)], [at(0)], [], []]), [], 'the camera is behind the tick, and the packet behind the camera')
  assert.deepEqual(compared([[at(5)], [], [], [], [at(0)]], [[at(5)], [at(0)], [], [], []]), ['missing interact mouse_over_entity'])
  assert.deepEqual(compared([[], [at(5)], []], [[at(5, 9)], [at(5)], []]), [], 'said again when the camera is there')
  assert.deepEqual(compared([[], [at(5)], []], [[at(6)], [at(5)], []]), ['extra interact mouse_over_entity'])
})

test('packetDifferences: who gets off a horse looks along its back while the camera comes down', () => {
  const at = (z: number, id = 5) => sent('interact', z * 10 + id, { action_id: 'mouse_over_entity', target_entity_id: id, position: { x: 0, y: 0, z } }), leaves = sent('interact', 1, { action_id: 'leave_vehicle' })
  const compared = (one: Sent, other: Sent, later: number, first = [leaves]) => packetDifferences([first, ...Array.from({ length: later - 1 }, () => []), [one]].map((vanilla, i) => ({ tick: BigInt(i), vanilla, ours: i === later ? [other] : vanilla })))
  assert.deepEqual([compared(at(1), at(2), 1), compared(at(1), at(2), 2)], [[], []])
  for (const differs of [compared(at(1), at(3), 1), compared(at(1), at(2, 6), 1), compared(at(1), at(2), 3), compared(at(1), at(2), 1, [])]) assert.deepEqual(differs, ['differs interact mouse_over_entity'])
})

test('packetDifferences: the hand is heard on a block every fourth or fifth tick', () => {
  const hit = (x = 0) => sent('level_sound_event', x, { sound_id: 'Hit', position: { x, y: 0, z: 0 }, entity_type: '' })
  const compared = (vanilla: number[], ours: number[], x = 0) => packetDifferences(Array.from({ length: 21 }, (_, i) => ({ tick: BigInt(i), vanilla: vanilla.includes(i) ? [hit()] : [], ours: ours.includes(i) ? [hit(x)] : [] })))
  assert.deepEqual([compared([0, 4, 9, 14], [0, 5, 10]), compared([0, 5], [0, 5, 10])], [[], []])
  assert.deepEqual([compared([0, 5, 20], [0, 5]), compared([0], []), compared([0], [0], 1)], [['missing level_sound_event Hit'], ['missing level_sound_event Hit'], ['differs level_sound_event Hit']])
})

test('packetDifferences: a command has an id that the client makes up', () => {
  const command = (uuid: string, text = '/x') => sent('command_request', uuid.charCodeAt(0) + text.length, { command: text, origin: { uuid } }), id = (digit: string) => `${digit.repeat(8)}-1111-4111-8111-111111111111`
  const compared = (one: Sent, other: Sent) => packetDifferences([{ tick: 1n, vanilla: [one], ours: [other] }])
  assert.deepEqual([compared(command(id('1')), command(id('2'))), compared(command(id('1')), command(id('2'), '/yy'))], [[], ['differs command_request']])
})

test('packetDifferences: what is said in each frame counts once, and how an anvil wears is a roll of the dice', () => {
  const respawn = sent('respawn'), wear = (damage: number, x = 0) => sent('anvil_damage', damage + x, { damage, position: { x, y: 0, z: 0 } })
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [respawn, respawn, respawn], ours: [respawn] }]), [])
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [wear(1)], ours: [] }, { tick: 2n, vanilla: [], ours: [wear(0)] }]), [])
  assert.deepEqual(packetDifferences([{ tick: 1n, vanilla: [wear(1)], ours: [wear(1, 5)] }]), ['differs anvil_damage'])
})

test('packetDifferences: an orb that only we ask for is a roll of the dice', () => {
  const orb = sent('spawn_experience_orb')
  assert.deepEqual([packetDifferences([{ tick: 1n, vanilla: [], ours: [orb] }]), packetDifferences([{ tick: 1n, vanilla: [orb], ours: [] }])], [[], ['missing spawn_experience_orb']])
})

test('packetDifferences: how often the held key tries to build in a tick does not count', () => {
  const click = (trigger: string, prediction: string) => sent('inventory_transaction', trigger.charCodeAt(0) + prediction.charCodeAt(0), { transaction: { transaction_type: 'item_use', transaction_data: { action_type: 'click_block', trigger_type: trigger, client_prediction: prediction } } })
  const press = click('player_input', 'failure'), fails = click('simulation_tick', 'failure'), builds = click('simulation_tick', 'success')
  const compared = (vanilla: Sent[], ours: Sent[]) => packetDifferences([{ tick: 1n, vanilla, ours }])
  assert.deepEqual([compared([fails, fails], [fails]), compared([press, fails], [press]), compared([builds, fails], [builds])], [[], [], []])
  assert.deepEqual([compared([fails], []), compared([builds], [fails])], [['missing inventory_transaction item_use click_block'], ['differs inventory_transaction item_use click_block']])
})

test('packetDifferences: without a block in the hand the tries of the held key do not count, and the id of a locked copy is made up', () => {
  const tries = (block: number) => sent('inventory_transaction', block, { transaction: { transaction_type: 'item_use', transaction_data: { action_type: 'click_block', trigger_type: 'simulation_tick', held_item: { network_id: 5, block_runtime_id: block, extra: {} }, client_prediction: 'failure' } } })
  const copy = (original: number, id: number) => sent('map_create_locked_copy', original * 16 + id, { original_map_id: original, new_map_id: id })
  const compared = (vanilla: Sent, ...ours: Sent[]) => packetDifferences([{ tick: 1n, vanilla: [vanilla], ours }])
  assert.deepEqual([compared(tries(0)), compared(tries(7))], [[], ['missing inventory_transaction item_use click_block']])
  assert.deepEqual([compared(copy(1, 2), copy(1, 3)), compared(copy(1, 2), copy(2, 2))], [[], ['differs map_create_locked_copy']])
})

test('packetDifferences: 1.16.201 cracks a block and lets go of it in its frames', () => {
  const dig = (action: string, face = 1, x = 1) => sent('player_action', face * 8 + x, { action, position: { x, y: 2, z: 3 }, face })
  const over = (vanilla: Sent[][], ours: Sent[][]) => packetDifferences(vanilla.map((packets, i) => ({ tick: BigInt(i), vanilla: packets, ours: ours[i]! })))
  const crack = dig('continue_break'), [near, far] = [61, 66].map(face => dig('abort_break', face)) as [Sent, Sent]
  assert.deepEqual([over([[crack], [], []], [[crack], [crack], [crack]]), over([[near], []], [[], [far]])], [[], []])
  assert.deepEqual(over([[crack], [], [], []], [[crack], [], [], [crack]]), ['extra player_action continue_break'])
  assert.deepEqual(over([[crack]], [[dig('continue_break', 1, 2)]]), ['differs player_action continue_break'])
  assert.deepEqual([over([[near]], [[dig('abort_break', 69)]]), over([[near], [], []], [[], [], [near]])], [['differs player_action abort_break'], ['late player_action abort_break']])
  assert.deepEqual(over([[dig('stop_break')], []], [[], [dig('stop_break')]]), ['late player_action stop_break'])
})
