// Joins a real server through a SOCKS5 proxy:
//   BEDROCK_SERVERS=<folder> npm run test:e2e        VERSION=1.21.42 for one of them
import assert from 'node:assert/strict'
import { suite, test } from 'node:test'
import { Client } from '../../src/index.ts'
import { VERSIONS } from '../../src/protocol/versions.ts'
import { installed, startServer } from '../support/server.ts'
import { startProxy } from '../support/socks.ts'

// from 1.26.60 on they are tested with NetherNet
const servers = installed(VERSIONS, 25000).filter(({ version }) => version.localeCompare('1.26.60', 'en', { numeric: true }) < 0)

for (const { build, version, port } of servers) suite(build, { timeout: 180_000 }, () => {
  test('through a proxy', async () => {
    const server = await startServer(build, port), proxy = await startProxy({ password: true })
    try {
      const client = await Client.connect({ host: 'localhost', port, version, username: 'Tester', proxy: `socks5://name:secret@127.0.0.1:${proxy.port}` })
      await client.tick()
      const { x, y, z } = client.player.position, to = { x: Math.floor(x) + 5, y: Math.round(y), z: Math.floor(z) }
      await client.player.goto(to)
      assert.ok(Math.abs(client.player.position.x - to.x - 0.5) < 1)
      assert.ok(proxy.passed.out > 50 && proxy.passed.in > 50)
      proxy.drop()
      await client.events.next('disconnect').catch(() => undefined)
      assert.equal(client.closed?.code, 'disconnected')
    } finally {
      proxy.stop()
      await server.stop()
    }
  })
})
