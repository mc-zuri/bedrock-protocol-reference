import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test, type TestContext } from 'node:test'
import { FakeConnection } from '../../test/support/fake-connection.ts'
import { startProxy } from '../../test/support/socks.ts'
import { Client } from './client.ts'
import { ManualClock } from './clock.ts'
import { connect, connectThrough, type ConnectionOptions } from './connection.ts'

const SERVER = { host: 'localhost', port: 19132, version: '1.21.42' }
const bedrock = createRequire(import.meta.url)('bedrock-protocol') as { createClient: (options: object) => object }
const asked = (t: TestContext, ...all: ConnectionOptions[]) => {
  const createClient = t.mock.method(bedrock, 'createClient', (options: object) => options)
  for (const options of all) connect(options)
  return createClient.mock.calls.map(call => call.result)
}

test('connect: a bedrock-protocol client, offline when nothing else is asked for', t => {
  assert.deepEqual(asked(t, SERVER, { ...SERVER, username: 'Tester', offline: false }), [
    { ...SERVER, offline: true, username: 'Reference', skipPing: true },
    { ...SERVER, offline: false, username: 'Tester', skipPing: true }
  ])
})

test('connect: a Realm, with an account', t => {
  const usual = { version: '1.21.42', offline: false, username: 'Reference', skipPing: true }, version = '1.21.42', pick = () => undefined
  assert.deepEqual(asked(t, { version, realm: { invite: 'abc' } }, { version, realm: { id: 12 } }, { version, realm: { pick } }), [
    { ...usual, realms: { realmInvite: 'abc' } }, { ...usual, realms: { realmId: '12' } }, { ...usual, realms: { pickRealm: pick } }
  ])
})

test('connect: who has to sign in gets the time for it', async t => {
  t.mock.method(bedrock, 'createClient', () => new FakeConnection())
  const clock = new ManualClock(), stop = new AbortController()
  const spawnOf = async (options: ConnectionOptions, limits?: { spawn: number }) => {
    const made = t.mock.method(Client.prototype, 'join', function (this: Client) { this.disconnect(); return Promise.resolve(this) }), { limits: { spawn } } = await Client.connect({ ...options, clock, limits, signal: stop.signal })
    made.mock.restore()
    return spawn
  }
  const realm = { version: '1.21.42', realm: { id: 1 } }
  assert.deepEqual([await spawnOf(SERVER), await spawnOf(realm), await spawnOf({ ...SERVER, offline: false }), await spawnOf(realm, { spawn: 5 })], [600, 18000, 18000, 5])
})

/** As the real one, it says that it is closed. */
class Closes extends FakeConnection {
  override close (): void { if (!this.closed) { super.close(); this.emit('close') } }
}

test('connect: through a proxy, until one of them ends it', async t => {
  const made = t.mock.method(bedrock, 'createClient', () => new Closes())
  const proxy = await startProxy(), address = `socks5://127.0.0.1:${proxy.port}`, clock = new ManualClock()
  t.after(proxy.stop)
  t.mock.method(Client.prototype, 'join', function (this: Client) { return Promise.resolve(this) })
  const client = await Client.connect({ ...SERVER, proxy: address, clock }), { host, port } = made.mock.calls[0]!.arguments[0] as { host: string, port: number }
  assert.deepEqual([host, port !== SERVER.port, 'proxy' in made.mock.calls[0]!.arguments[0]!], ['127.0.0.1', true, false])
  const ended = new Promise(resolve => { client.events.on('disconnect', resolve) })
  proxy.drop()
  await ended
  assert.equal(client.closed?.code, 'disconnected')
  assert.ok(await connectThrough(SERVER))
  made.mock.mockImplementation(() => { throw new Error('No such version') })
  await assert.rejects(connectThrough({ ...SERVER, proxy: address }), /No such version/)
})

test('connect: only a server with RakNet can be behind a proxy', async () => {
  const proxy = 'socks5://127.0.0.1:1'
  await assert.rejects(connectThrough({ ...SERVER, transport: 'nethernet', proxy }), { code: 'not_possible' })
  await assert.rejects(connectThrough({ version: '1.21.42', realm: { id: 1 }, proxy } as unknown as ConnectionOptions), { code: 'not_possible' })
})
