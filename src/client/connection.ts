// The part of bedrock-protocol's client that is used here: a test can take its place.
import { createRequire } from 'node:module'
import type { PacketsOut } from '../protocol/packets.ts'
import type { PacketIn } from '../protocol/wire.ts'

export interface Connection {
  on (event: 'packet', listener: (packet: { data: PacketIn, /** the packet as it came */ fullBuffer?: Buffer }) => void): unknown
  on (event: 'disconnect' | 'kick', listener: (packet: { reason?: string | number, message?: string }) => void): unknown
  on (event: 'error', listener: (error: Error) => void): unknown
  on (event: 'spawn' | 'close', listener: () => void): unknown
  queue: <Name extends keyof PacketsOut>(name: Name, params: PacketsOut[Name]) => void
  close: () => void
}

export interface ConnectionOptions { host: string, port: number, version: string, username?: string, offline?: boolean, [option: string]: unknown }

export function connect (options: ConnectionOptions): Connection {
  const { createClient }: { createClient: (options: ConnectionOptions) => Connection } = createRequire(import.meta.url)('bedrock-protocol')
  return createClient({ offline: true, username: 'Reference', skipPing: true, ...options })
}
