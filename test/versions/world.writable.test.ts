// What the client asks for can be written on every version, and reads back whole.
import assert from 'node:assert/strict'
import { suite, test } from 'node:test'
import { clientCacheBlobStatus } from '../../src/protocol/codecs/client_cache_blob_status.ts'
import { subchunkRequests } from '../../src/protocol/codecs/subchunk_request.ts'
import { Dimension } from '../../src/protocol/enums.ts'
import { versionInfo } from '../../src/protocol/version-info.ts'
import { Wire, type PacketOut } from '../../src/protocol/wire.ts'
import { hashOf } from '../../src/state/world.ts'
import { versions } from '../support/versions.ts'

for (const version of versions) {
  suite(version, () => {
    const wire = new Wire(version), info = versionInfo(version)
    const same = (packet: PacketOut) => {
      const bytes = wire.write(packet), read = wire.read(bytes)
      assert.equal(read.name, packet.name)
      assert.deepEqual(wire.write(read), bytes)
      return read
    }

    test('client_cache_blob_status', () => {
      const read = same({ name: 'client_cache_blob_status', params: clientCacheBlobStatus({ unanswered: [1n, 2n ** 64n - 1n], blobs: new Map([['1', Buffer.alloc(0)]]) }) })
      assert.ok(read.name === 'client_cache_blob_status')
      assert.deepEqual([read.params.missing.map(hashOf), read.params.have.map(hashOf)], [[2n ** 64n - 1n], [1n]])
    })

    if (info.subchunkRequestForm !== 'none') {
      test('subchunk_request', () => {
        const requests = subchunkRequests({ x: 1, z: -2, dimension: Dimension.Overworld, sections: [-4, 19] }, info)
        const asked = requests.flatMap(params => {
          const read = same({ name: 'subchunk_request', params })
          assert.ok(read.name === 'subchunk_request')
          const { origin, requests } = read.params
          return origin && requests ? requests.map(by => 'dx' in by ? [origin.x + by.dx, origin.y + by.dy, origin.z + by.dz] : [origin.x + by.x, origin.y + by.y, origin.z + by.z]) : [[read.params.x, read.params.y, read.params.z]]
        })
        assert.deepEqual(asked, [[1, -4, -2], [1, 19, -2]])
      })
    }
  })
}
