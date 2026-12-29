// The part of bedrock-protocol's client that is used here: a test can take its place.
import { createRequire } from 'node:module'
import { ActionError } from '../errors.ts'
import type { PacketsOut } from '../protocol/packets.ts'
import type { PacketIn } from '../protocol/wire.ts'
import { openTunnel } from './socks.ts'

export interface Connection {
  on (event: 'packet', listener: (packet: { data: PacketIn, /** the packet as it came */ fullBuffer?: Buffer }) => void): unknown
  on (event: 'disconnect' | 'kick', listener: (packet: { reason?: string | number, message?: string }) => void): unknown
  on (event: 'error', listener: (error: Error) => void): unknown
  on (event: 'spawn' | 'close', listener: () => void): unknown
  queue: <Name extends keyof PacketsOut>(name: Name, params: PacketsOut[Name]) => void
  close: () => void
}

/** One that the account may join. */
export interface Realm { id: number, name: string, motd: string, /** Of who has it. */ owner: string | null, /** "OPEN" */ state: string, expired: boolean }
/** By the code or the link of an invite, which is accepted; by its id; or one of all that the account has. */
export type RealmChoice = { invite: string } | { id: number } | { pick: (realms: Realm[]) => Realm | undefined | Promise<Realm | undefined> }

interface LoginOptions {
  version: string
  /** The name of an offline player. With an account the name for its tokens: they are kept, and the next time nobody has to sign in. */
  username?: string
  /** False signs in with a Microsoft account: `onMsaCode` gets the code for it. */
  offline?: boolean
  /** Those of bedrock-protocol. */
  [option: string]: unknown
}
export interface ServerOptions extends LoginOptions { host: string, port: number, /** `socks5://name:password@host:port`, for a server with RakNet. */ proxy?: string | undefined, realm?: undefined }
export interface RealmOptions extends LoginOptions { realm: RealmChoice, proxy?: undefined }
export type ConnectionOptions = ServerOptions | RealmOptions

const chosen = (realm: RealmChoice) => 'invite' in realm ? { realmInvite: realm.invite } : 'id' in realm ? { realmId: String(realm.id) } : { pickRealm: realm.pick }

/** Without the proxy: that takes a while, and `connectThrough` waits for it. */
export function connect ({ realm, ...options }: ConnectionOptions): Connection {
  const { createClient }: { createClient: (options: object) => Connection } = createRequire(import.meta.url)('bedrock-protocol')
  return createClient({ offline: !realm, username: 'Reference', skipPing: true, ...options, ...realm && { realms: chosen(realm) } })
}

export async function connectThrough ({ proxy, ...options }: ConnectionOptions, signal?: AbortSignal): Promise<Connection> {
  if (proxy === undefined) return connect(options as ConnectionOptions)
  if (options.realm ?? (options['transport'] ?? 'raknet') !== 'raknet') throw new ActionError('not_possible', 'Only a server with RakNet can be behind a proxy')
  const { host, port } = options as ServerOptions
  const tunnel = await openTunnel({ host, port }, proxy, signal)
  try {
    const connection = connect({ ...options, host: '127.0.0.1', port: tunnel.port })
    connection.on('close', tunnel.close)
    void tunnel.lost.then(() => { connection.close() })
    return connection
  } catch (error) {
    tunnel.close()
    throw error
  }
}
