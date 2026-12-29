import assert from 'node:assert/strict'
import { createSocket } from 'node:dgram'
import { test } from 'node:test'
import type { Found, Target } from '../shared/messages.ts'
import { findServers, readPong } from '../server/lan.ts'
import { lookUp, realmOf, versionOf, type Ask, type Ping } from '../server/remote.ts'

const REMOTE: Extract<Target, { kind: 'remote' }> = { kind: 'remote', host: 'server.test', port: 19132, signIn: false }
const ask = (more: Partial<Ask> = {}): Ask => ({ say: () => {}, confirm: () => Promise.resolve(false), choose: () => Promise.resolve(0), signal: new AbortController().signal, ...more })
const answers = (answer: Awaited<ReturnType<Ping>>): Ping => () => Promise.resolve(answer)
const silent: Ping = () => Promise.reject(new Error('Ping timed out'))

test('the newest version of a protocol', () => {
  assert.deepEqual([versionOf(748), versionOf('748'), versionOf(1)], ['1.21.42', '1.21.42', undefined])
})

test('the server tells how it speaks and its version', async () => {
  const { connection } = await lookUp(REMOTE, '', ask(), answers({ transport: 'raknet', protocol: '748' }))
  assert.deepEqual(connection, { host: 'server.test', port: 19132, version: '1.21.42', transport: 'raknet' })
  const found = await lookUp({ ...REMOTE, networkId: '12' }, '1.26.70', ask(), answers({ transport: 'nethernet', version: 4, networkId: 12n }))
  assert.deepEqual([found.connection['transport'], found.connection['nethernet'], found.connection.version], ['nethernet', { signalling: 'lan', networkId: '12' }, '1.26.70'])
})

test('an address is asked in both ways, and only at its port', async () => {
  const asked: object[] = []
  await lookUp(REMOTE, '', ask(), options => {
    asked.push(options)
    return 'nethernet' in options ? Promise.resolve({ transport: 'nethernet', signalling: 'http', protocol: 748 }) : Promise.reject(new Error('Ping timed out'))
  })
  assert.deepEqual(asked.map(options => 'nethernet' in options && options.nethernet), [false, { signalling: 'http' }])
})

test('a version has to be chosen when the server does not tell it', async () => {
  await assert.rejects(lookUp(REMOTE, '', ask(), silent), /No server answers at server\.test:19132/)
  assert.equal((await lookUp(REMOTE, '1.20.80', ask(), silent)).connection.version, '1.20.80')
  await assert.rejects(lookUp(REMOTE, '', ask(), answers({ transport: 'raknet', protocol: 3 })), /protocol 3/)
  await assert.rejects(lookUp(REMOTE, '', ask(), answers({ transport: 'nethernet', version: 4, protocol: 748 })), /does not tell its version/)
})

test('the key of a server is asked about once, and again after a no', async () => {
  const said = [false, true]
  let asked = 0
  const { connection } = await lookUp(REMOTE, '', ask({ confirm: () => Promise.resolve(said[asked++]!) }), answers({ transport: 'nethernet', signalling: 'http', protocol: 748 }))
  const { onServerKey } = connection['nethernet'] as { onServerKey: (key: string, origin: string) => Promise<boolean> }, key = () => onServerKey('sha256:1', 'http://server.test:19132')
  assert.deepEqual([await key(), await key(), await key(), asked], [false, true, true, 2])
})

test('a sign-in shows its code', async () => {
  const said: unknown[] = [], { connection } = await lookUp({ ...REMOTE, signIn: true }, '1.21.42', ask({ say: (...args) => { said.push(...args) } }), silent)
  assert.equal(connection.offline, false);
  (connection['onMsaCode'] as (code: object) => void)({ verification_uri: 'https://sign.in', user_code: 'ABC' })
  assert.deepEqual(said, ['Sign in with the code ABC at', 'https://sign.in'])
})

test('a server behind a proxy is not asked past it', async () => {
  const proxy = 'socks5://127.0.0.1:1080', asked: Ping = () => { throw new Error('It was asked') }
  await assert.rejects(lookUp({ ...REMOTE, proxy }, '', ask(), asked), /Choose the version/)
  assert.deepEqual((await lookUp({ ...REMOTE, proxy }, '1.21.42', ask(), asked)).connection, { host: 'server.test', port: 19132, version: '1.21.42', transport: 'raknet', proxy })
})

test('a Realm: by its invite, or chosen by its name', async () => {
  const shown: string[][] = [], choosing = ask({ choose: (_question, choices) => { shown.push(choices); return Promise.resolve(1) } }), usual = { motd: '', owner: null, state: 'OPEN', expired: false }
  assert.deepEqual([realmOf({ kind: 'realm', invite: 'abc' }, '1.26.70', choosing).connection.realm, realmOf({ kind: 'realm' }, '1.26.70', choosing).connection.offline], [{ invite: 'abc' }, false])
  const { realm } = realmOf({ kind: 'realm' }, '1.26.70', choosing).connection, realms = [{ ...usual, id: 1, name: 'one' }, { ...usual, id: 2, name: 'two', state: 'CLOSED' }, { ...usual, id: 3, name: 'three', expired: true }]
  assert.equal((await (realm as { pick: (all: typeof realms) => Promise<unknown> }).pick(realms)), realms[1])
  assert.deepEqual(shown, [['one', 'two (closed)', 'three (expired)']])
})

function pong (text: string): Buffer {
  const head = Buffer.alloc(35)
  head[0] = 0x1c
  head.writeUInt16BE(Buffer.byteLength(text), 33)
  return Buffer.concat([head, Buffer.from(text)])
}

test('the search tells each server once', async () => {
  assert.equal(readPong(Buffer.from([0x1c, 1])), undefined)
  assert.equal(readPong(pong('OTHER;a;1')), undefined)
  const server = createSocket('udp4'), found: Found[] = []
  server.on('message', (message, { port, address }) => { if (message[0] === 1) for (let i = 0; i < 2; i++) server.send(pong('MCPE;TEST server;748;1.21.44;0;10;1;level;Survival;1;19140;19141;'), port, address) })
  await new Promise<void>(resolve => { server.bind(0, '127.0.0.1', () => { resolve() }) })
  const { port } = server.address()
  await findServers(one => { found.push(one) }, { time: 300, addresses: ['127.0.0.1'], ports: [port], nethernet: false })
  server.close()
  assert.deepEqual(found, [{ name: 'TEST server', host: '127.0.0.1', port: 19140, transport: 'raknet', version: '1.21.42' }])
})
