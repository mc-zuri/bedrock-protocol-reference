import assert from 'node:assert/strict'
import { createSocket } from 'node:dgram'
import { once } from 'node:events'
import { test, type TestContext } from 'node:test'
import { startProxy } from '../../test/support/socks.ts'
import { openTunnel } from './socks.ts'

/** A server that says everything again. */
async function echo (t: TestContext): Promise<number> {
  const socket = createSocket('udp4')
  socket.on('message', (datagram, { port }) => { socket.send(['again ', datagram], port, '127.0.0.1') })
  socket.bind(0, '127.0.0.1')
  await once(socket, 'listening')
  t.after(() => { socket.close() })
  return socket.address().port
}

async function through (t: TestContext, options: Parameters<typeof startProxy>[0], login = '', host = '127.0.0.1') {
  const proxy = await startProxy(options), port = await echo(t)
  t.after(proxy.stop)
  const tunnel = await openTunnel({ host, port }, `socks5://${login}127.0.0.1:${proxy.port}`)
  t.after(tunnel.close)
  return { proxy, tunnel }
}

async function says (t: TestContext, port: number, text: string): Promise<string> {
  const socket = createSocket('udp4')
  t.after(() => { socket.close() })
  socket.send(text, port, '127.0.0.1')
  const [answer] = await once(socket, 'message') as [Buffer]
  return answer.toString()
}

test('datagrams go through the proxy and back, to an address and to a name', async t => {
  for (const host of ['127.0.0.1', 'localhost']) {
    const { proxy, tunnel } = await through(t, {}, '', host)
    assert.equal(await says(t, tunnel.port, 'hello'), 'again hello')
    assert.deepEqual(proxy.passed, { out: 1, in: 1 })
  }
})

test('a datagram that is too long for the proxy is lost, and the next ones go on', async t => {
  const { tunnel } = await through(t, {}), socket = createSocket('udp4')
  t.after(() => { socket.close() })
  socket.send(Buffer.alloc(65_500), tunnel.port, '127.0.0.1')
  assert.equal(await says(t, tunnel.port, 'hello'), 'again hello')
})

test('it logs in', async t => {
  const { proxy } = await through(t, { password: true }, 'me%40home:se%3Acret@')
  assert.equal(proxy.login, 'me@home se:cret')
})

test('the relay may be named in each way, and what is no answer is dropped', async t => {
  for (const address of [[3, 9, ...Buffer.from('127.0.0.1')], [1, 127, 0, 0, 1]]) {
    const relay = createSocket('udp4')
    t.after(() => { relay.close() })
    relay.on('message', (_datagram, { port }) => {
      const send = (...bytes: number[]) => { relay.send(Buffer.from(bytes), port, '127.0.0.1') }
      send(0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 65)
      send(0, 0, 0, 9, 0, 0, 0, 0, 0, 0, 66)
      send(0, 0, 0, 3, 1, 120, 0, 0, 67)
      send(0, 0, 0, 4, ...Array.from({ length: 18 }, () => 0), 68)
    })
    relay.bind(0, '127.0.0.1')
    await once(relay, 'listening')
    const { port } = relay.address(), { tunnel } = await through(t, { says: [undefined, Buffer.from([5, 0, 0, ...address, port >> 8, port & 255])] })
    const socket = createSocket('udp4'), got: string[] = []
    t.after(() => { socket.close() })
    const both = new Promise<void>(resolve => { socket.on('message', datagram => { if (got.push(datagram.toString()) === 2) resolve() }) })
    socket.send('hello', tunnel.port, '127.0.0.1')
    await both
    assert.deepEqual(got.toSorted(), ['C', 'D'])
  }
  // one with IPv6
  await through(t, { says: [undefined, Buffer.from([5, 0, 0, 4, ...Array.from({ length: 15 }, () => 0), 1, 0, 80])] })
})

test('it says why the proxy does not do it', async t => {
  const refused = async (message: RegExp, says: Array<Buffer | undefined>, login = '') => { await assert.rejects(through(t, { says, password: login !== '' }, login), { code: 'disconnected', message }) }
  await refused(/does not speak SOCKS5/, [Buffer.from('HT')])
  await refused(/wants another login/, [Buffer.from([5, 255])])
  await refused(/does not take the name/, [undefined, Buffer.from([1, 1])], 'me:no@')
  await refused(/does not relay datagrams/, [undefined, Buffer.from([5, 7, 0, 1])])
  await refused(/it says 99/, [undefined, Buffer.from([5, 99, 0, 1])])
  await refused(/has closed the connection/, [Buffer.alloc(0)])
  const { port, stop } = await startProxy()
  stop()
  const server = { host: '127.0.0.1', port: 1 }
  await assert.rejects(openTunnel(server, `socks5://127.0.0.1:${port}`), { code: 'disconnected', message: /ECONNREFUSED/ })
  // 1080 is the usual port
  await assert.rejects(openTunnel(server, 'socks5://127.0.0.77'), { code: 'disconnected' })
  await assert.rejects(openTunnel(server, 'http://127.0.0.1'), { code: 'not_possible' })
})

test('it waits for the proxy until a signal ends that, or its time is over', async t => {
  // it takes the connection, and says one byte of two
  const { port, stop } = await startProxy({ says: [Buffer.from([5])] }), abort = new AbortController()
  t.after(stop)
  const waiting = openTunnel({ host: '127.0.0.1', port: 1 }, `socks5://127.0.0.1:${port}`, abort.signal)
  abort.abort()
  await assert.rejects(waiting, { code: 'cancelled' })
  t.mock.method(AbortSignal, 'timeout', () => { const soon = new AbortController(); setImmediate(() => { soon.abort() }); return soon.signal })
  await assert.rejects(openTunnel({ host: '127.0.0.1', port: 1 }, `socks5://127.0.0.1:${port}`), { code: 'disconnected', message: /does not answer/ })
})

test('it tells when the proxy ends it, and not when it was closed itself', async t => {
  const { proxy, tunnel } = await through(t, {})
  proxy.drop()
  await tunnel.lost
  const other = await through(t, {})
  let told = false
  void other.tunnel.lost.then(() => { told = true })
  other.tunnel.close()
  other.tunnel.close()
  await new Promise(resolve => { setTimeout(resolve, 20) })
  assert.equal(told, false)
})
