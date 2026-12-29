// The dedicated servers that are installed in BEDROCK_SERVERS: started as for the tests, in a world of the demo.
import { VERSIONS } from '../../src/index.ts'
import { installed, startServer, type Server } from '../../test/support/server.ts'
import type { Choices, Login } from '../shared/messages.ts'

const PORT = 25000
/** From this version on the server can send hashes, and from 1.26.60 on it speaks NetherNet. */
const HASHES = '1.19.80', NETHERNET = '1.26.60'
const since = (version: string, first: string): boolean => version.localeCompare(first, 'en', { numeric: true }) >= 0

const servers = () => installed(VERSIONS, PORT)

export function choices (): Choices {
  // the newest build of each version, the newest version first
  const known = new Map(servers().map(({ version, build }) => [version, { version, build, hashes: since(version, HASHES) }]))
  return known.size ? { versions: [...known.values()].reverse() } : { versions: [], problem: 'No server found: set BEDROCK_SERVERS to a folder with one dedicated server in a folder for each version' }
}

export interface Running extends Server { connection: Record<string, unknown> }

export async function startDedicated ({ version, hashes, world, gameMode }: Login): Promise<Running> {
  const found = servers().findLast(server => server.version === version)
  if (!found) throw new Error(`No server of ${version} is installed`)
  const nethernet = since(version, NETHERNET)
  const server = await startServer(found.build, found.port, nethernet ? 'nethernet' : 'raknet', {
    world: 'protocol-reference-demo',
    properties: {
      'server-name': `TEST demo ${found.build}`,
      'level-type': world === 'flat' ? 'FLAT' : 'DEFAULT',
      gamemode: gameMode,
      'client-side-chunk-generation-enabled': false,
      ...(since(version, HASHES) && { 'block-network-ids-are-hashes': hashes })
    }
  })
  // a server of its own on this computer: its key is not one to ask about
  return { ...server, connection: nethernet ? { transport: 'nethernet', nethernet: { signalling: 'http', onServerKey: () => true } } : { transport: 'raknet' } }
}
