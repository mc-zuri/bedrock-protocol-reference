// A SOCKS5 proxy in front of a RakNet server (RFC 1928, RFC 1929): the client speaks to a port of this computer, from which each
// datagram goes to the proxy, and the answers come back.
import { lookup } from 'node:dns/promises'
import { createSocket, type Socket as DatagramSocket } from 'node:dgram'
import { once } from 'node:events'
import { connect, isIPv4, type Socket } from 'node:net'
import { ActionError } from '../errors.ts'

export interface Tunnel { /** On 127.0.0.1. */ port: number, close: () => void, /** When the proxy has ended it. */ lost: Promise<void> }

const VERSION = 5, NO_LOGIN = 0, PASSWORD = 2, UDP_ASSOCIATE = 3
const IPV4 = 1, NAME = 3, IPV6 = 4
/** What the proxy says to a request, from 1. */
const REPLIES = ['general failure', 'not allowed', 'the network is unreachable', 'the host is unreachable', 'the connection is refused', 'the time is over', 'it does not relay datagrams', 'it does not know this kind of address']
/** In ms, for the proxy to be ready. */
const PATIENCE = 10_000

const ignore = () => {}
const fails = (message: string, cause?: unknown) => new ActionError('disconnected', `The proxy: ${message}`, { cause })

/** The address of the server before each datagram: a name is looked up by the proxy. */
function headerFor (host: string, port: number): Buffer {
  const name = Buffer.from(host), address = isIPv4(host) ? [IPV4, ...host.split('.').map(Number)] : [NAME, name.length, ...name]
  return Buffer.from([0, 0, 0, ...address, port >> 8, port & 255])
}

/** How long that is in an answer; undefined for a part of a datagram, which nothing here puts together. */
function headerLength (datagram: Buffer): number | undefined {
  const [,, part, kind, first = 0] = datagram
  if (part !== 0) return undefined
  return kind === IPV4 ? 10 : kind === IPV6 ? 22 : kind === NAME ? 7 + first : undefined
}

async function take (socket: Socket, length: number, signal: AbortSignal): Promise<Buffer> {
  for (;;) {
    const got = socket.read(length) as Buffer | null
    if (got?.length === length) return got
    if (socket.readableEnded || got) throw fails('it has closed the connection')
    await Promise.race([once(socket, 'readable', { signal }), once(socket, 'end', { signal })])
  }
}

/** Logs in, and asks where the datagrams are to go. */
async function associate (socket: Socket, { username, password, hostname }: URL, signal: AbortSignal): Promise<{ host: string, port: number }> {
  const login = [username, password].map(part => Buffer.from(decodeURIComponent(part)))
  socket.write(Buffer.from(username ? [VERSION, 2, NO_LOGIN, PASSWORD] : [VERSION, 1, NO_LOGIN]))
  const [version, way] = await take(socket, 2, signal)
  if (version !== VERSION) throw fails('it does not speak SOCKS5')
  if (way === PASSWORD) {
    socket.write(Buffer.concat([Buffer.from([1]), ...login.flatMap(part => [Buffer.from([part.length]), part])]))
    if ((await take(socket, 2, signal))[1] !== 0) throw fails('it does not take the name and the password')
  } else if (way !== NO_LOGIN) throw fails('it wants another login')
  socket.write(Buffer.from([VERSION, UDP_ASSOCIATE, 0, IPV4, 0, 0, 0, 0, 0, 0]))
  const [, reply = 0, , kind] = await take(socket, 4, signal)
  if (reply) throw fails(REPLIES[reply - 1] ?? `it says ${reply}`)
  const address = await take(socket, kind === IPV4 ? 4 : kind === IPV6 ? 16 : (await take(socket, 1, signal))[0]!, signal), port = (await take(socket, 2, signal)).readUInt16BE()
  const host = kind === NAME ? address.toString() : kind === IPV4 ? address.join('.') : Array.from({ length: 8 }, (_, i) => address.readUInt16BE(i * 2).toString(16)).join(':')
  // zeros are the address of the proxy itself
  return { host: address.every(byte => byte === 0) ? hostname.replace(/^\[|\]$/g, '') : host, port }
}

const bound = async (socket: DatagramSocket, signal: AbortSignal, address?: string) => {
  socket.bind(0, address)
  await once(socket, 'listening', { signal })
}

/** `proxy` is `socks5://name:password@host:port`. */
export async function openTunnel (server: { host: string, port: number }, proxy: string, stop?: AbortSignal): Promise<Tunnel> {
  const url = new URL(proxy), header = headerFor(server.host, server.port)
  if (!/^socks5h?:$/.test(url.protocol)) throw new ActionError('not_possible', `A proxy has an address such as socks5://127.0.0.1:1080, not ${url.protocol}`)
  const signal = AbortSignal.any([AbortSignal.timeout(PATIENCE), ...stop ? [stop] : []])
  const socket = connect({ host: url.hostname.replace(/^\[|\]$/g, ''), port: Number(url.port || 1080) }), front = createSocket('udp4'), sockets: DatagramSocket[] = [front]
  const lost = Promise.withResolvers<void>()
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    socket.destroy()
    for (const one of sockets) one.close()
  }
  try {
    await once(socket, 'connect', { signal })
    const relay = await associate(socket, url, signal), { address, family } = await lookup(relay.host), back = createSocket(family === 6 ? 'udp6' : 'udp4')
    sockets.push(back)
    await bound(front, signal, '127.0.0.1')
    await bound(back, signal)
    let client = 0
    front.on('message', (datagram, { port }) => {
      client = port
      back.send([header, datagram], relay.port, address)
    })
    back.on('message', datagram => {
      const length = headerLength(datagram)
      if (length !== undefined && client) front.send(datagram.subarray(length), client, '127.0.0.1')
    })
    // a datagram that did not get out is lost as any other, and a connection that fails is closed next
    for (const one of [...sockets, socket]) one.on('error', ignore)
    // the proxy relays for as long as this is open
    socket.on('close', () => {
      if (closed) return
      close()
      lost.resolve()
    })
    socket.resume()
    return { port: front.address().port, close, lost: lost.promise }
  } catch (error) {
    close()
    if (stop?.aborted) throw new ActionError('cancelled', 'Cancelled while it waited for the proxy', { cause: error })
    throw error instanceof ActionError ? error : fails(signal.aborted ? 'it does not answer' : (error as Error).message, error)
  }
}
