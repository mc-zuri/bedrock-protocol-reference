// The dedicated servers that are installed in BEDROCK_SERVERS: started as for the tests, in a world of the demo.
import { VERSIONS } from '../../src/index.ts'
import { installed, startServer } from '../../test/support/server.ts'
import type { Choices, Target } from '../shared/messages.ts'
import type { Running } from './running.ts'
import { savedWorlds } from './worlds/saved.ts'

const PORT = 25000
/** From this version on the server can send hashes, and from 1.26.60 on it speaks NetherNet. */
const HASHES = '1.19.80', NETHERNET = '1.26.60'
const since = (version: string, first: string): boolean => version.localeCompare(first, 'en', { numeric: true }) >= 0

const servers = () => installed(VERSIONS, PORT)

/** The newest version first, and its newest build. */
export function choices (): Choices {
  const builds = new Map(servers().map(({ version, build }) => [version, build]))
  const versions = VERSIONS.map(version => ({ version, hashes: since(version, HASHES), ...(builds.has(version) && { build: builds.get(version)! }) })).reverse()
  return { versions, worlds: savedWorlds(), ...(!builds.size && { problem: 'No dedicated server found: set BEDROCK_SERVERS to a folder with one dedicated server in a folder for each version' }) }
}

export async function startDedicated (version: string, hashes: boolean, { world, gameMode }: Extract<Target, { kind: 'dedicated' }>): Promise<Running> {
  const found = servers().findLast(server => server.version === version)
  if (!found) throw new Error(`No server of ${version} is installed`)
  const nethernet = since(version, NETHERNET)
  const server = await startServer(found.build, found.port, nethernet ? 'nethernet' : 'raknet', {
    world: 'protocol-reference-demo',
    pack: process.env['TEST_PACK'] === '1',
    properties: {
      'server-name': `TEST demo ${found.build}`,
      'level-type': world === 'flat' ? 'FLAT' : 'DEFAULT',
      gamemode: gameMode,
      'client-side-chunk-generation-enabled': false,
      ...(since(version, HASHES) && { 'block-network-ids-are-hashes': hashes })
    }
  })
  // a server of its own on this computer: its key is not one to ask about
  const connection = { host: '127.0.0.1', port: server.port, version }
  return { ...server, connection: nethernet ? { ...connection, transport: 'nethernet', nethernet: { signalling: 'http', onServerKey: () => true } } : { ...connection, transport: 'raknet' } }
}
