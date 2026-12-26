import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PacketsIn, PacketsSent } from './packets.ts'
import { readRequests, readResponses, writeRequests, type Action } from './requests.ts'
import { Wire } from './wire.ts'
import { globalsOf } from '../../test/support/fake.ts'

const source = { container: 'hotbar', slot: 3, stackId: 7 } as const, destination = { container: 'cursor', slot: 0, stackId: -5 } as const
const ACTIONS: Action[] = [
  { type: 'take', count: 2, source, destination }, { type: 'place', count: 2, source, destination },
  { type: 'place_in_container', count: 2, source, destination }, { type: 'take_out_container', count: 2, source, destination },
  { type: 'swap', source, destination }, { type: 'drop', count: 2, source, randomly: true },
  { type: 'destroy', count: 2, source }, { type: 'consume', count: 2, source }, { type: 'create', result: 1 },
  { type: 'lab_table_combine' }, { type: 'non_implemented' }, { type: 'beacon_payment', primary: 1, secondary: 10 },
  { type: 'mine_block', hotbarSlot: 2, durability: 5, stackId: 9 }, { type: 'craft_recipe', recipe: 300, times: 1 },
  { type: 'craft_recipe_auto', recipe: 300, times: 1, ingredients: [{ type: 'item', name: 'stick', metadata: 0, count: 1 }] },
  { type: 'craft_creative', entry: 300, times: 1 }, { type: 'optional', recipe: 300, name: 0 },
  { type: 'craft_grindstone_request', recipe: 300, times: 1, cost: 4 }, { type: 'craft_loom_request', pattern: 'bo', times: 1 },
  { type: 'craft_disc_press', track: 'record.cat', times: 1 },
  { type: 'results_deprecated', times: 1, items: [{ name: 'stick', count: 4, metadata: 0, stackId: 0 }] }
]
/** One version for each form of the packets. */
const VERSIONS = ['1.16.201', '1.16.210', '1.18.30', '1.20.10', '1.21.20', '1.21.42', '1.26.20', '1.26.40', '1.26.70']

test('every action is read as it was written, on versions of every form', () => {
  const seen = new Set<string>()
  for (const version of VERSIONS) {
    const globals = globalsOf(version), wire = new Wire(version)
    const actions = ACTIONS.filter(({ type }) => globals.version.actions.has(type))
    for (const action of actions) {
      seen.add(action.type)
      const bytes = wire.write({ name: 'item_stack_request', params: writeRequests([{ id: -3, names: ['Name'], actions: [action] }], globals) })
      const [request] = readRequests(wire.read(bytes).params as PacketsSent['item_stack_request'], globals)
      const expected = action.type === 'craft_recipe_auto' && globals.version.ingredientForm === 'none' ? { ...action, ingredients: [] } : action
      assert.deepEqual([request?.id, request?.actions], [-3, [expected]], version)
    }
  }
  assert.deepEqual(ACTIONS.filter(({ type }) => !seen.has(type)), [])
})

test('the names of a request, and why they are filtered', () => {
  const globals = globalsOf('1.21.42'), wire = new Wire('1.21.42')
  for (const cause of ['anvil_text', 'cartography_text', undefined] as const) {
    const bytes = wire.write({ name: 'item_stack_request', params: writeRequests([{ id: -1, names: ['Name'], actions: [], cause }], globals) })
    assert.deepEqual(readRequests(wire.read(bytes).params as PacketsSent['item_stack_request'], globals), [{ id: -1, names: ['Name'], actions: [], ...(cause && { cause }) }])
  }
})

test('a bundle has an id', () => {
  const globals = globalsOf('1.21.42'), wire = new Wire('1.21.42')
  const action: Action = { type: 'take', count: 1, source: { container: 'dynamic', slot: 1, stackId: 4, dynamicId: 6 }, destination }
  const bytes = wire.write({ name: 'item_stack_request', params: writeRequests([{ id: -1, names: [], actions: [action] }], globals) })
  assert.deepEqual(readRequests(wire.read(bytes).params as PacketsSent['item_stack_request'], globals)[0]?.actions, [action])
})

test('a number or a text that is not there is 0 or empty', () => {
  const globals = globalsOf('1.21.42'), source = { slot_type: { container_id: 'cursor' } }
  const at = { container: 'cursor', slot: 0, stackId: 0 }
  const read = (action: object) => readRequests({ requests: [{ request_id: -1, custom_names: [], actions: [action] }] } as unknown as PacketsSent['item_stack_request'], globals)[0]?.actions[0]
  const expected: Array<[object, object]> = [
    [{ type_id: 'drop', source }, { count: 0, source: at, randomly: false }], [{ type_id: 'create' }, { result: 0 }], [{ type_id: 'beacon_payment' }, { primary: 0, secondary: 0 }],
    [{ type_id: 'mine_block' }, { hotbarSlot: 0, durability: 0, stackId: 0 }], [{ type_id: 'craft_recipe' }, { recipe: 0, times: 1 }], [{ type_id: 'craft_recipe_auto' }, { recipe: 0, times: 1, ingredients: [] }],
    [{ type_id: 'craft_creative' }, { entry: 0, times: 1 }], [{ type_id: 'optional' }, { recipe: 0, name: 0 }], [{ type_id: 'craft_grindstone_request' }, { recipe: 0, times: 1, cost: 0 }],
    [{ type_id: 'craft_loom_request' }, { pattern: '', times: 1 }], [{ type_id: 'craft_disc_press' }, { track: '', times: 1 }], [{ type_id: 'results_deprecated' }, { items: [], times: 1 }]
  ]
  for (const [raw, action] of expected) assert.deepEqual(read(raw), { type: 'type_id' in raw && raw.type_id, ...action })
})

test('what cannot be written or read', () => {
  const read = (action: object, version = '1.21.42') => readRequests({ requests: [{ request_id: -1, custom_names: [], actions: [action] }] } as unknown as PacketsSent['item_stack_request'], globalsOf(version))
  assert.throws(() => writeRequests([{ id: -1, names: [], actions: [{ type: 'craft_loom_request', pattern: 'bo', times: 1 }] }], globalsOf('1.16.210')), /1\.16\.210 has no craft_loom_request/)
  assert.throws(() => read({ type_id: 'dance' }), /Unknown action type dance/)
  assert.throws(() => read({ type_id: 'consume', count: 1 }), /no slot/)
  assert.throws(() => read({ type_id: 'consume', source: { slot_type: { container_id: 200 }, slot: 1 } }), /Unknown container 200/)
  assert.throws(() => read({ type_id: 'consume', source: { container_id: 200, slot_id: 1 } }, '1.16.201'), /Unknown container 200/)
})

test('responses: the status in every form, and what is in the slots', () => {
  const { version } = globalsOf('1.21.42')
  const containers = [{ slot_type: { container_id: 'hotbar', dynamic_container_id: undefined }, slots: [{ slot: 3, count: 5, custom_name: 'Name' }] }]
  const read = (response: object) => readResponses({ responses: [{ request_id: -1, ...response }] } as unknown as PacketsIn['item_stack_response'], version)[0]
  assert.deepEqual([{ status: 'ok' }, { status: 'error' }, { status: 'invalid_craft_request' }, { status: 49 }, { result: 7 }, {}].map(r => read(r)?.status), [0, 1, 1, 49, 7, 0])
  assert.deepEqual(read({ status: 'ok', containers })?.slots, [{ container: 'hotbar', slot: 3, count: 5, stackId: 0, name: 'Name', durability: 0 }])
})
