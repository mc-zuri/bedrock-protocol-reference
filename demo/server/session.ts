// One player on one server: from the login to the logout.
import { Client } from '../../src/index.ts'
import type { Key, Login, Status, Vec, WalkOptions } from '../shared/messages.ts'
import { startDedicated } from './dedicated.ts'
import { Feed, type Tell } from './feed.ts'
import { Walks } from './walks.ts'

const PLAYER = 'Player'

export class Session {
  private readonly tell: Tell
  private status: Status = { stage: 'out' }
  private leaving = new AbortController()
  private work: Promise<void> = Promise.resolve()
  private client: Client | undefined
  private feed: Feed | undefined
  private walks: Walks | undefined

  constructor (tell: Tell) { this.tell = tell }

  /** For a page that has come. */
  greet (): void {
    this.tell('status', this.status)
    this.feed?.all()
  }

  login (login: Login): void {
    if (this.status.stage !== 'out') return
    this.leaving = new AbortController()
    this.work = this.play(login, this.leaving.signal)
  }

  /** Leaves, and waits until the server has stopped. */
  async logout (): Promise<void> {
    this.leaving.abort()
    await this.work
  }

  /** Who presses a key walks by itself again. */
  key (key: Key, pressed: boolean): void {
    if (pressed) this.walks?.stop()
    this.client?.input.setKey(key, pressed)
  }

  goTo (block: Vec, face: Vec, options: WalkOptions): void { void this.walks?.go(block, face, options) }
  stop (): void { this.walks?.stop() }
  releaseKeys (): void { this.client?.input.clearKeys() }
  look (look: { yaw: number, pitch: number, turn: number }): void { this.feed?.turned(look) }

  private say (status: Status): void {
    this.status = status
    this.tell('status', status)
  }

  private async play (login: Login, signal: AbortSignal): Promise<void> {
    const { version, cache } = login
    let message: string | undefined
    try {
      this.say({ stage: 'server', version })
      const server = await startDedicated(login)
      try {
        signal.throwIfAborted()
        this.say({ stage: 'joining', version })
        const client = await Client.connect({ host: '127.0.0.1', port: server.port, version, username: PLAYER, chunkCache: cache, signal, ...server.connection })
        this.client = client
        try {
          const ended = new Promise<string | undefined>(resolve => {
            client.events.on('disconnect', ({ error }) => { resolve(error.message) })
            signal.addEventListener('abort', () => { resolve(undefined) }, { once: true })
          })
          this.say({ stage: 'playing', version })
          this.feed = new Feed(client, this.tell)
          this.walks = new Walks(client, this.tell)
          message = await ended
        } finally {
          this.walks?.close()
          this.feed?.stop()
          this.walks = this.feed = this.client = undefined
          client.disconnect()
        }
      } finally { await server.stop() }
    } catch (error) {
      if (!signal.aborted) message = (error as Error).message
    }
    this.say({ stage: 'out', ...(message && { message }) })
  }
}
