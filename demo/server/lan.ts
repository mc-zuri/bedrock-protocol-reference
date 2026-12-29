// The servers of the local network, by both ways in which they can be found: RakNet's ping, and NetherNet's discovery.
import { createSocket } from 'node:dgram'
import { createRequire } from 'node:module'
import { networkInterfaces } from 'node:os'
import type { Found } from '../shared/messages.ts'
import { versionOf } from './remote.ts'

/** Those of Minecraft; a dedicated server has the first by default. */
const PORTS = [19132, 19133]
const MAGIC = Buffer.from('00ffff00fefefefefdfdfdfd12345678', 'hex')
const PING = 0x01, PONG = 0x1c
/** Of a pong before its text: the kind, a time, the id of the server, the magic, and the length. */
const HEAD = 35

export interface Search { signal?: AbortSignal, /** In ms. */ time?: number, addresses?: string[], ports?: number[], nethernet?: boolean }

/** The address that all computers of each network hear. */
function everybody (): string[] {
  const own = Object.values(networkInterfaces()).flat().filter(at => at?.family === 'IPv4')
  const last = (address: string, mask: string) => address.split('.').map((part, i) => (Number(part) | (~Number(mask.split('.')[i]) & 255))).join('.')
  return [...new Set(['255.255.255.255', ...own.map(at => at!.internal ? at!.address : last(at!.address, at!.netmask))])]
}

/** "MCPE;name;protocol;version;players;most;id;level;mode;its number;port;...": it answers at 19132 too when it plays at another port. */
export function readPong (message: Buffer): { id: string, name: string, protocol: number, port: number } | undefined {
  if (message[0] !== PONG || message.length < HEAD) return undefined
  const [game, name = '', protocol, , , , , , , , port] = message.toString('utf8', HEAD, HEAD + message.readUInt16BE(HEAD - 2)).split(';')
  return game === 'MCPE' ? { id: message.toString('hex', 9, 17), name, protocol: Number(protocol), port: Number(port) || 0 } : undefined
}

export async function findServers (tell: (found: Found) => void, { signal, time = 3000, addresses = everybody(), ports = PORTS, nethernet = true }: Search = {}): Promise<void> {
  const known = new Set<string>(), socket = createSocket('udp4')
  const add = (key: string, found: Found) => {
    if (known.has(key)) return
    known.add(key)
    tell(found)
  }
  socket.on('error', () => {})
  socket.on('message', (message, { address, port }) => {
    const pong = readPong(message), version = pong && versionOf(pong.protocol)
    // a server answers through each network of its computer
    if (pong) add(pong.id, { name: pong.name, host: address, port: pong.port || port, transport: 'raknet', ...(version && { version }) })
  })
  await new Promise<void>(resolve => { socket.bind(0, () => { resolve() }) })
  socket.setBroadcast(true)
  const ping = () => {
    const packet = Buffer.concat([Buffer.from([PING]), Buffer.alloc(8), MAGIC, Buffer.alloc(8, 1)])
    for (const address of addresses) for (const port of ports) socket.send(packet, port, address, () => {})
  }
  // a packet can be lost
  const timer = setInterval(ping, 1000), stopNethernet = nethernet ? findNethernet(add) : undefined
  ping()
  await new Promise<void>(resolve => {
    const wait = setTimeout(resolve, time)
    signal?.addEventListener('abort', () => { clearTimeout(wait); resolve() }, { once: true })
  })
  clearInterval(timer)
  stopNethernet?.()
  socket.close()
}

/** It asks every two seconds by itself. */
function findNethernet (add: (key: string, found: Found) => void): () => void {
  interface Pong { sender_id: bigint | { toString: () => string }, data: string }
  const require = createRequire(import.meta.url)
  const { Client } = require('nethernet') as { Client: new (id: bigint, address: string) => { on: ((event: 'pong', listener: (pong: Pong) => void) => unknown) & ((event: 'error', listener: () => void) => unknown), close: () => void } }
  const { NethernetServerAdvertisement } = require('bedrock-protocol/src/nethernet/advertisement') as { NethernetServerAdvertisement: { fromBuffer: (data: Buffer) => { motd: string, version: number, protocol: number } } }
  const client = new Client(0n, '255.255.255.255')
  client.on('error', () => {})
  client.on('pong', ({ sender_id: sender, data }) => {
    try {
      const { motd, version: format, protocol } = NethernetServerAdvertisement.fromBuffer(Buffer.from(data, 'hex')), networkId = String(sender)
      // format 4 does not name the protocol
      const version = format === 4 ? undefined : versionOf(protocol)
      add(networkId, { name: motd, networkId, transport: 'nethernet', ...(version && { version }) })
    } catch { /* not of a world that can be read */ }
  })
  return () => { client.close() }
}
