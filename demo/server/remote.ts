// A server elsewhere: finds out how it speaks, and which version.
import { createRequire } from 'node:module'
import { join } from 'node:path'
import minecraftData from 'minecraft-data'
import { VERSIONS, type Realm } from '../../src/index.ts'
import type { Target } from '../shared/messages.ts'
import type { Running } from './running.ts'

/** The tokens of a sign-in: bedrock-protocol writes them there. */
export const PROFILES = join(import.meta.dirname, '../.profiles')

type Answer = { transport: 'raknet' | 'nethernet', signalling?: string, protocol?: number | string, version?: number | string, networkId?: bigint }
export type Ping = (options: object) => Promise<Answer>
/** The page asks who plays. */
export interface Ask { say: (message: string, link?: string) => void, confirm: (question: string) => Promise<boolean>, /** The number of one of them. */ choose: (question: string, choices: string[]) => Promise<number>, signal: AbortSignal }

const protocols = new Map(VERSIONS.map(version => [minecraftData(`bedrock_${version}`)?.version.version, version]))
/** The newest version that speaks it. */
export const versionOf = (protocol: unknown): string | undefined => protocols.get(Number(protocol))

/** The keys that the player has said yes to, until the demo stops. */
const trusted = new Set<string>()

/** What a sign-in needs. */
const account = ({ say }: Ask) => ({
  offline: false,
  profilesFolder: PROFILES,
  onMsaCode: ({ verification_uri: link, user_code: code }: { verification_uri: string, user_code: string }) => { say(`Sign in with the code ${code} at`, link) }
})
/** Its console is elsewhere, and it goes on when the player leaves. */
const notOurs = {
  command: () => { throw new Error('Only a server that the demo has started has its console here') },
  stop: () => Promise.resolve()
}

export function realmOf ({ invite }: Extract<Target, { kind: 'realm' }>, version: string, ask: Ask): Running {
  const pick = async (realms: Realm[]) => realms[await ask.choose('Which Realm?', realms.map(({ name, state, expired }) => `${name}${expired ? ' (expired)' : state === 'OPEN' ? '' : ' (closed)'}`))]
  return { connection: { version, realm: invite ? { invite } : { pick }, ...account(ask) }, ...notOurs }
}

export async function lookUp ({ host, port, networkId, signIn, proxy }: Extract<Target, { kind: 'remote' }>, chosen: string, ask: Ask, ping: Ping = (createRequire(import.meta.url)('bedrock-protocol') as { ping: Ping }).ping): Promise<Running> {
  const { confirm, signal } = ask
  if (proxy) {
    // a question would go past the proxy
    if (!chosen) throw new Error('Choose the version: a server behind a proxy is not asked for it')
    return { connection: { host, port, version: chosen, transport: 'raknet', proxy, ...(signIn && account(ask)) }, ...notOurs }
  }
  let answer: Answer | undefined
  try {
    // by an address only in the ways that ask this port: the discovery of NetherNet would take any world of that computer
    answer = networkId
      ? await ping({ transport: 'nethernet', nethernet: { signalling: 'lan', networkId }, signal })
      : await Promise.any([{ transport: 'raknet' }, { transport: 'nethernet', nethernet: { signalling: 'http' } }].map(way => ping({ host, port, timeout: 3000, signal, ...way })))
  } catch (error) {
    signal.throwIfAborted()
    if (!chosen) throw new Error(`No server answers at ${networkId ?? `${host}:${port}`}. With a version chosen it is tried all the same.`, { cause: error })
  }
  // format 4 of NetherNet does not name the protocol
  const named = answer && !(answer.transport === 'nethernet' && answer.version === 4) && answer.protocol !== undefined
  const version = chosen || (named ? versionOf(answer!.protocol) : undefined)
  if (!version) throw new Error(named ? `The server speaks protocol ${answer!.protocol}, which is not known here` : 'The server does not tell its version: choose it. One with NetherNet never does.')
  const onServerKey = async (key: string, origin: string) => {
    const known = `${origin} ${key}`
    if (!trusted.has(known) && await confirm(`${origin} says that its key is ${key}. Go on?`)) trusted.add(known)
    return trusted.has(known)
  }
  const nethernet = answer?.transport === 'nethernet' && (answer.signalling === 'http' ? { signalling: 'http', onServerKey } : { signalling: 'lan', networkId: networkId ?? String(answer.networkId) })
  return {
    connection: {
      host, port, version,
      ...(nethernet ? { transport: 'nethernet', nethernet } : { transport: 'raknet' }),
      ...(signIn && account(ask))
    },
    ...notOurs
  }
}
