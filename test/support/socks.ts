// A SOCKS5 proxy on this computer, which relays datagrams.
import { createSocket, type Socket as DatagramSocket } from 'node:dgram'
import { once } from 'node:events'
import { createServer, type AddressInfo, type Socket } from 'node:net'

export interface Proxy { port: number, /** Datagrams to the server, and from it. */ passed: { out: number, in: number }, /** The login it has got. */ login: string, /** Ends what clients have open. */ drop: () => void, stop: () => void }

/** `says` are its answers in place of the right ones, in order: to the greeting, to the login and to the request. */
export async function startProxy ({ password = false, says = [] }: { password?: boolean, says?: Array<Buffer | undefined> } = {}): Promise<Proxy> {
  const open = new Set<Socket>(), relays = new Set<DatagramSocket>()
  const proxy: Proxy = {
    port: 0, passed: { out: 0, in: 0 }, login: '',
    drop: () => { for (const socket of open) socket.resetAndDestroy() },
    stop: () => { proxy.drop(); server.close(); for (const relay of relays) relay.close() }
  }
  const server = createServer(socket => {
    open.add(socket)
    socket.on('error', () => {})
    socket.on('close', () => { open.delete(socket) })
    const steps = [
      () => Promise.resolve(Buffer.from([5, password ? 2 : 0])),
      ...password ? [(data: Buffer) => { const length = data[1]!; proxy.login = `${String(data.subarray(2, 2 + length))} ${String(data.subarray(3 + length))}`; return Promise.resolve(Buffer.from([1, 0])) }] : [],
      async () => { const { port } = await relayed(); return Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, port >> 8, port & 255]) }
    ]
    let step = 0
    socket.on('data', data => {
      const now = step++
      void (async () => { const usual = await steps[now]?.(data as Buffer); const answer = says[now] ?? usual; if (answer?.length) socket.write(answer); else if (answer) socket.end() })()
    })
  })
  async function relayed (): Promise<AddressInfo> {
    const relay = createSocket('udp4'), out = createSocket('udp4')
    relays.add(relay).add(out)
    let client = 0
    relay.on('message', (datagram, { port }) => {
      client = port
      const named = datagram[3] === 3, end = named ? 5 + datagram[4]! : 8, host = named ? datagram.subarray(5, end).toString() : datagram.subarray(4, 8).join('.')
      proxy.passed.out++
      out.send(datagram.subarray(end + 2), datagram.readUInt16BE(end), host === 'localhost' ? '127.0.0.1' : host)
    })
    out.on('message', (datagram, { address, port }) => {
      proxy.passed.in++
      relay.send([Buffer.from([0, 0, 0, 1, ...address.split('.').map(Number), port >> 8, port & 255]), datagram], client, '127.0.0.1')
    })
    relay.bind(0, '127.0.0.1')
    out.bind(0, '127.0.0.1')
    await Promise.all([once(relay, 'listening'), once(out, 'listening')])
    return relay.address()
  }
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  proxy.port = (server.address() as AddressInfo).port
  return proxy
}
