// The bytes of what no recording has. They are worked out by hand from the types of the fields: a packet that is written and read
// with the same wrong type comes back right.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { suite, test } from 'node:test'
import { readRequests, readResponses, writeRequests, type Action } from '../../src/protocol/requests.ts'
import { VERSIONS, type BedrockVersion } from '../../src/protocol/versions.ts'
import type { PacketOut } from '../../src/protocol/wire.ts'
import { ITEMS } from '../support/fake.ts'
import { setup, type CaseFile } from '../support/inventory-case.ts'
import { fromJson } from '../support/json.ts'
import { versions } from '../support/versions.ts'

const hexOf = (text: string) => Buffer.from([text.length, ...Buffer.from(text)]).toString('hex')

for (const version of versions) {
  const from = (first: BedrockVersion) => VERSIONS.indexOf(version) >= VERSIONS.indexOf(first)
  suite(version, () => {
    const { wire, globals } = setup(version, ITEMS)
    const request = (action: Action) => {
      const hex = wire.write({ name: 'item_stack_request', params: writeRequests([{ id: -1, actions: [action], names: [] }], globals) } as PacketOut).toString('hex')
      const packet = wire.read(Buffer.from(hex, 'hex'))
      assert.ok(packet.name === 'item_stack_request')
      return { hex, action: readRequests(packet.params, globals)[0]?.actions[0] }
    }
    const response = (hex: string) => {
      const packet = wire.read(Buffer.from(hex, 'hex'))
      assert.ok(packet.name === 'item_stack_response')
      assert.equal(wire.write(packet).toString('hex'), hex)
      return readResponses(packet.params, globals.version)
    }
    const has = (hex: string, bytes: string) => assert.ok(hex.includes(bytes), `${bytes} is not in ${hex}`)

    test('a refused request has no containers', () => {
      // one response, status 1, request -1 (zigzag), and from 1.26.40 that there are none (1.26.40 and 1.26.45 say it twice)
      const none = from('1.26.51') ? '00' : from('1.26.40') ? '0000' : ''
      assert.deepEqual(response('9401' + '01' + '01' + '01' + none), [{ id: -1, status: 1, slots: [] }])
      assert.deepEqual(response('9401' + '01' + '31' + '01' + none), [{ id: -1, status: 49, slots: [] }]) // a status without a name
    })

    test('the ids and the tier of a trader are zigzag', () => {
      // window 6 is for trading (15), size 0, tier 1, the ids 1008 and -1, a name, two flags, and offers with nothing in them
      const hex = '50' + '06' + '0f' + '00' + '02' + 'e00f' + '01' + hexOf('x') + '01' + '01' + '0a0000'
      const packet = wire.read(Buffer.from(hex, 'hex'))
      assert.ok(packet.name === 'update_trade')
      assert.partialDeepStrictEqual(packet.params, { window_type: 'trading', size: 0, trade_tier: 1, villager_unique_id: 1008n, entity_unique_id: -1n, display_name: 'x' })
      assert.equal(wire.write(packet).toString('hex'), hex)
    })

    if (from('1.17.30')) {
      test('a material reducer makes a list of items', () => {
        const { cases } = fromJson(readFileSync(new URL(`../fixtures/inventory/${version}/packets.json`, import.meta.url), 'utf8')) as CaseFile
        const recorded = cases.flatMap(c => c.packets).find(p => p.name === 'crafting_data')?.hex ?? ''
        assert.ok(recorded.endsWith('0001')) // no reducers, and that the recipes are all
        // one reducer: of 2, two items: 64 of -1 and 3 of 5
        const hex = recorded.slice(0, -4) + '01' + '04' + '02' + '01' + '8001' + '0a' + '06' + '01'
        const packet = wire.read(Buffer.from(hex, 'hex'))
        assert.ok(packet.name === 'crafting_data')
        assert.deepEqual(packet.params.material_reducers, [{ mix: 2, items: [{ network_id: -1, count: 64 }, { network_id: 5, count: 3 }] }])
        assert.equal(wire.write(packet).toString('hex'), hex)
      })
    }

    if (from('1.17.40')) {
      test('the cost of a grindstone is zigzag', () => {
        const action: Action = { type: 'craft_grindstone_request', recipe: 7, times: 1, cost: 1 }
        const sent = request(action)
        has(sent.hex, (from('1.26.40') ? '07000000' : '0e') + (from('1.21.20') ? '01' : '') + '02')
        assert.deepEqual(sent.action, action)
      })
    }

    if (from('1.21.20')) {
      test('the id of a bundle is four bytes, the lowest first', () => {
        const action: Action = { type: 'drop', count: 1, randomly: false, source: { container: 'dynamic', dynamicId: 300, slot: 2, stackId: 5 } }
        const sent = request(action)
        has(sent.hex, (from('1.21.30') ? '01' : '') + '2c010000' + '02')
        assert.deepEqual(sent.action, action)
      })
    }

    if (from('1.26.40')) {
      test('a result: the count is two bytes, without a sign', () => {
        const sent = request({ type: 'results_deprecated', times: 1, items: [{ name: 'stick', count: 40000 }] })
        has(sent.hex, hexOf('minecraft:stick') + '00' + '409c')
        assert.ok(sent.action?.type === 'results_deprecated')
        assert.equal(sent.action.items[0]?.count, 40000)
      })

      test('a result can be a molang expression or a tag', () => {
        // type and legacy type, the text, for molang its version (two bytes), count, block, and 10 bytes of nothing more
        const extra = '0a' + '00'.repeat(10)
        for (const [item, fields] of [['02' + '02' + hexOf('q.a') + 'ffff', { type: 'molang', expression: 'q.a', version: -1 }], ['03' + '03' + hexOf('t'), { type: 'item_tag', tag: 't' }]] as const) {
          const { hex } = request({ type: 'results_deprecated', times: 1, items: [{ name: 'stick', count: 1 }] })
          const stick = '01' + '01' + hexOf('minecraft:stick') + '00' + '0100' + '00' + extra
          has(hex, stick)
          const other = hex.replace(stick, item + '0100' + '00' + extra)
          const packet = wire.read(Buffer.from(other, 'hex'))
          assert.equal(wire.write(packet).toString('hex'), other)
          assert.ok(packet.name === 'item_stack_request')
          assert.partialDeepStrictEqual(packet.params.requests[0]?.actions[0], { result_items: [{ ...fields, count: 1 }] })
        }
      })

      test('the filtered name is there or not', () => {
        const present = from('1.26.51') ? '' : '01'
        const slot = (filtered: string) => '9401' + '01' + '00' + '01' + present + '01' + '01' + '00' + '00' + '01' + '02' + '02' + '01' + present + '01' + '0a' + hexOf('x') + filtered + '00'
        for (const filtered of ['00', '01' + hexOf('y')]) {
          assert.deepEqual(response(slot(filtered)).map(r => r.slots.map(s => [s.slot, s.count, s.stackId, s.name, s.filteredName])), [[[2, 1, 5, 'x', filtered === '00' ? undefined : 'y']]])
        }
      })
    }
  })
}
