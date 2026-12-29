// All players of this process, by their names.
import { ActionError, type Client } from '../../src/index.ts'
import { Played } from './played.ts'

export interface Login {
  host?: string | undefined
  port?: number | undefined
  version?: string | undefined
  username: string
  signIn?: boolean | undefined
  proxy?: string | undefined
  /** The code of an invite, or the name of one that the account has. */
  realm?: string | undefined
  trustKey?: boolean | undefined
}
/** Joins, and may ask somebody to sign in meanwhile. */
export type Join = (login: Login, tell: (message: string) => void, signal: AbortSignal) => Promise<Client>

interface Coming { player: Promise<Played>, stop: AbortController, says: Promise<string> }

export class Players {
  private readonly join: Join
  private readonly patience: number | undefined
  private readonly all = new Map<string, Played>()
  private readonly coming = new Map<string, Coming>()
  /** Whose first call has only got what somebody has to do. */
  private readonly awaited = new Set<string>()

  constructor (join: Join, patience?: number) {
    this.join = join
    this.patience = patience
  }

  get names (): string[] { return [...this.all.values()].map(({ name }) => name) }

  /** The player with this name, or the only one. */
  of (name?: string): Played {
    const found = name === undefined ? this.all.size === 1 ? [...this.all.values()][0] : undefined : this.all.get(name.toLowerCase())
    if (found) return found
    throw new ActionError('not_possible', !this.all.size ? 'No player is on a server: use connect first' : name === undefined ? `Say which player: ${this.names.join(', ')}` : `There is no player ${name}, but ${this.names.join(', ')}`)
  }

  /** Gives the player, or what somebody has to do before it can join: then the next call waits on. */
  async connect (login: Login, signal: AbortSignal): Promise<Played | string> {
    const key = login.username.toLowerCase(), before = this.all.get(key)
    if (before && this.awaited.delete(key)) return before
    if (before) throw new ActionError('not_possible', `${before.name} is on a server already`)
    const known = this.coming.get(key), coming = known ?? this.begin(key, login), abort = () => { coming.stop.abort() }
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
    // who has been told once waits for the player itself
    try {
      const come = await Promise.race([coming.player, ...known ? [] : [coming.says]])
      if (typeof come === 'string') this.awaited.add(key)
      else this.awaited.delete(key)
      return come
    } finally { signal.removeEventListener('abort', abort) }
  }

  private begin (key: string, login: Login): Coming {
    const stop = new AbortController(), says = Promise.withResolvers<string>()
    const player = this.join(login, says.resolve, stop.signal).then(client => {
      const played = new Played(login.username, client, this.patience)
      this.all.set(key, played)
      client.events.on('disconnect', () => { this.all.delete(key) })
      return played
    }).finally(() => { this.coming.delete(key) })
    // nobody may wait for it while somebody signs in
    player.catch(() => {})
    const coming = { player, stop, says: says.promise }
    this.coming.set(key, coming)
    return coming
  }

  async close (): Promise<void> {
    for (const { stop } of this.coming.values()) stop.abort()
    await Promise.all([...this.all.values()].map(player => player.leave()))
    this.all.clear()
  }
}
