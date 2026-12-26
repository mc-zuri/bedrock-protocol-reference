// The bytes of what no recording has. They are worked out by hand from the types of the fields: a packet that is written and read
// with the same wrong type comes back right.
import assert from 'node:assert/strict'
import { suite, test } from 'node:test'
import { VERSIONS, type PacketOut } from '@bedrock-reference/core'
import { versions } from '@bedrock-reference/testing'
import { readRequests, readResponses, writeRequests, type Action } from '../../src/requests.ts'
import { setup } from '../case.ts'
import { ITEMS } from '../fake.ts'

const hexOf = (text: string) => Buffer.from([text.length, ...Buffer.from(text)]).toString('hex')

for (const version of versions) {
  const from = (first: string) => VERSIONS.indexOf(version) >= VERSIONS.indexOf(first)
  suite(version, () => {
    const { wire, context } = setup(version, ITEMS)
    const request = (action: Action) => {
      const hex = wire.write({ name: 'item_stack_request', params: writeRequests([{ id: -1, actions: [action], names: [] }], context) } as PacketOut).toString('hex')
      const packet = wire.read(Buffer.from(hex, 'hex'))
      assert.ok(packet.name === 'item_stack_request')
      return { hex, action: readRequests(packet.params, context)[0]?.actions[0] }
    }
    const response = (hex: string) => {
      const packet = wire.read(Buffer.from(hex, 'hex'))
      assert.ok(packet.name === 'item_stack_response')
      assert.equal(wire.write(packet).toString('hex'), hex)
      return readResponses(packet.params, context.version)
    }
    const has = (hex: string, bytes: string) => assert.ok(hex.includes(bytes), `${bytes} is not in ${hex}`)

    test('a refused request has no containers', () => {
      // one response, status 1, request -1 (zigzag), and from 1.26.40 that there are none (1.26.40 and 1.26.45 say it twice)
      const none = from('1.26.51') ? '00' : from('1.26.40') ? '0000' : ''
      assert.deepEqual(response('9401' + '01' + '01' + '01' + none), [{ id: -1, status: 1, slots: [] }])
    })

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

      test('the filtered name is there or not', () => {
        const present = from('1.26.51') ? '' : '01'
        const slot = (filtered: string) => '9401' + '01' + '00' + '01' + present + '01' + '01' + '00' + '00' + '01' + '02' + '02' + '01' + present + '01' + '0a' + hexOf('x') + filtered + '00'
        for (const filtered of ['00', '01' + hexOf('y')]) {
          assert.deepEqual(response(slot(filtered)).map(r => r.slots.map(s => [s.slot, s.count, s.stackId, s.name])), [[[2, 1, 5, 'x']]])
        }
      })
    }
  })
}
