// An MCP client that talks to the server without a process between them, and a player on a floor behind it.
import { Client as McpClient, InMemoryTransport } from '@modelcontextprotocol/client'
import { building } from '../../test/support/building.ts'
import { Players, type Join } from '../server/players.ts'
import { createServer, type Options } from '../server/server.ts'

export type Game = ReturnType<typeof building>

export async function talking (join: Join, { patience, ...options }: Options & { patience?: number } = {}) {
  const players = new Players(join, patience), server = createServer(players, options), client = new McpClient({ name: 'test', version: '1.0.0' }), [here, there] = InMemoryTransport.createLinkedPair()
  // the two packages have the same transport, each with a type of its own
  await Promise.all([server.connect(there as never), client.connect(here)])
  /** The text of a result; an error begins with "!". */
  const call = async (name: string, args: Record<string, unknown> = {}, signal?: AbortSignal) => {
    const { content, isError } = await client.callTool({ name, arguments: args }, signal ? { signal } : {}) as { content: Array<{ text: string }>, isError?: boolean }
    return `${isError ? '!' : ''}${content[0]!.text}`
  }
  return { players, client, call, close: () => Promise.all([client.close(), players.close()]) }
}

/** With one player, Steve, whose time goes on by itself. */
export async function playing (items: Record<string, number>, options?: Options & { patience?: number }) {
  const game = building(items), talk = await talking(() => Promise.resolve(game.client), options)
  let goes = true
  const time = (async () => {
    while (goes) {
      game.each()
      await new Promise(setImmediate)
      await game.clock.tick()
    }
  })()
  const close = async () => {
    await talk.close()
    goes = false
    await time
  }
  await talk.call('connect', { username: 'Steve' })
  return { ...game, ...talk, close }
}
