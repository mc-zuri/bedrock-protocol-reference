// Recorded packets of the vanilla client and server, on every version.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { writeRequests } from '../../src/requests.ts'
import { Fixture } from '../fixtures.ts'
import { versions } from '@bedrock-reference/testing'

for (const version of versions) {
  test(`${version}: recorded requests are read and written back to the same bytes`, () => {
    const fixture = new Fixture(version)
    for (const bytes of fixture.requests) {
      const requests = fixture.readRequest(bytes)
      const written = fixture.wire.write({ name: 'item_stack_request', params: writeRequests(requests, fixture.context) })
      assert.equal(written.toString('hex'), bytes.toString('hex'), JSON.stringify(requests))
    }
  })

  test(`${version}: recorded responses are read whole`, () => {
    const fixture = new Fixture(version)
    for (const bytes of fixture.responses) {
      assert.equal(fixture.wire.write(fixture.wire.read(bytes)).toString('hex'), bytes.toString('hex'))
      for (const { id, status, slots } of fixture.readResponse(bytes)) {
        assert.ok(id < 0 && id % 2 !== 0, `request id ${id}`)
        assert.ok(Number.isInteger(status))
        for (const slot of slots) {
          assert.match(slot.container, /^[a-z]\w+$/)
          assert.ok(slot.count === 0 || slot.stackId > 0, JSON.stringify(slot))
        }
      }
    }
  })
}
