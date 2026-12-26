// Recorded packets of the vanilla client and server, on every version.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Fixture, versions } from './fixtures.ts'

for (const version of versions) {
  test(`${version}: recorded requests are read and written back to the same bytes`, () => {
    const fixture = new Fixture(version)
    for (const bytes of fixture.requests) {
      const requests = fixture.readRequest(bytes)
      const written = fixture.wire.write({ name: 'item_stack_request', params: fixture.codec.write(requests) })
      assert.equal(written.toString('hex'), bytes.toString('hex'), JSON.stringify(requests))
    }
  })

  test(`${version}: recorded responses are read whole`, () => {
    const fixture = new Fixture(version)
    for (const bytes of fixture.responses) {
      const { name, params } = fixture.wire.read(bytes)
      assert.equal(fixture.wire.write({ name, params }).toString('hex'), bytes.toString('hex'))
      for (const { id, status, slots } of fixture.codec.readResponses(params)) {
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
