// Several players in one process, each with a connection of its own.
import { Board } from '../build/board.ts'
import type { BuildOptions, BuildResult } from '../build/builder.ts'
import type { Structure } from '../build/structure.ts'
import { blockKey } from '../state/world.ts'
import { Client, type ConnectOptions } from './client.ts'
import type { ConnectionOptions } from './connection.ts'
import type { Wait } from './waiter.ts'

/** That of `player.build`, of all together. `lost`: who has not stayed until the end, and why. */
export interface CrewResult extends BuildResult { lost: Array<{ client: Client, error: unknown }> }

export class Crew {
  readonly clients: readonly Client[]

  constructor (clients: readonly Client[]) { this.clients = clients }

  /** Lets them join one after the other: `Crew.connect(['One', 'Two'].map(username => ({ host, port, version, username })))`. When one can not, none stays. */
  static async connect (players: ReadonlyArray<ConnectionOptions & ConnectOptions & Pick<Wait, 'signal'>>): Promise<Crew> {
    const clients: Client[] = []
    try {
      for (const options of players) clients.push(await Client.connect(options))
      return new Crew(clients)
    } catch (error) {
      for (const client of clients) client.disconnect()
      throw error
    }
  }

  /**
   * They build it together: each has a part of it, helps the others when that is done, and uses what it has itself, or its share of the `chests`.
   * When one of them drops out the others do its part. It fails only when none of them gets to the end.
   */
  async build (structure: Structure, options: Omit<BuildOptions, 'board'>): Promise<CrewResult> {
    const board = new Board(), all = await Promise.allSettled(this.clients.map(({ player }) => player.build(structure, { ...options, board })))
    const results = all.flatMap(one => one.status === 'fulfilled' ? [one.value] : []), lost = all.flatMap((one, i) => one.status === 'rejected' ? [{ client: this.clients[i]!, error: one.reason as unknown }] : [])
    if (!results.length && lost[0]) throw lost[0].error
    const sum = (of: 'placed' | 'broken') => results.reduce((count, result) => count + result[of], 0)
    return {
      placed: sum('placed'),
      broken: sum('broken'),
      skipped: [...new Map(results.flatMap(({ skipped }) => skipped).map(one => [blockKey(one.position), one])).values()],
      left: [...new Map(results.flatMap(({ left }) => left).map(at => [blockKey(at), at])).values()],
      lost
    }
  }

  disconnect (): void { for (const client of this.clients) client.disconnect() }
  [Symbol.dispose] (): void { this.disconnect() }
}
