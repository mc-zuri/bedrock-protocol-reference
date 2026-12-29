// One player on one server: from the login to the logout.
import { connect } from '../../src/client/connection.ts'
import { BedrockPhysicsEngine, Client, type HotbarSlot } from '../../src/index.ts'
import type { Key, Login, Status, Task, Vec, WalkOptions } from '../shared/messages.ts'
import { startDedicated, type Running } from './dedicated.ts'
import { Feed, type Tell } from './feed.ts'
import { Hands } from './hands.ts'
import { readIcons } from './items.ts'
import { Packets } from './packets.ts'
import { Panels } from './panels.ts'
import { Tasks } from './tasks.ts'
import { Walks } from './walks.ts'

const PLAYER = 'Player'

/** The parts of a game that listen to the page. */
interface Game { client: Client, server: Running, feed: Feed, walks: Walks, hands: Hands, panels: Panels, tasks: Tasks }

export class Session {
  private readonly tell: Tell
  private status: Status = { stage: 'out' }
  private leaving = new AbortController()
  private work: Promise<void> = Promise.resolve()
  private game: Game | undefined
  /** The debug panel is open: also before the game begins. */
  private debugs = false

  constructor (tell: Tell) { this.tell = tell }

  /** For a page that has come. */
  greet (): void {
    this.tell('status', this.status)
    this.game?.feed.all()
    this.game?.panels.all()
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
    if (pressed) this.game?.walks.stop()
    this.game?.client.input.setKey(key, pressed)
  }

  goTo (block: Vec, face: Vec, options: WalkOptions): void { void this.game?.walks.go(block, face, options) }
  stop (): void { this.game?.walks.stop() }
  releaseKeys (): void {
    this.game?.client.input.clearKeys()
    this.game?.hands.release()
  }
  look (look: { yaw: number, pitch: number, turn: number }): void { this.game?.feed.turned(look) }

  attack (pressed: boolean): void { this.act('Attack', ({ hands }) => { hands.attack(pressed) }) }
  use (pressed: boolean): void { this.act('Use', ({ hands }) => hands.use(pressed)) }
  select (slot: number): void { if (Number.isInteger(slot) && slot >= 0 && slot < 9) this.act('Select', ({ client: { player } }) => { player.select(slot as HotbarSlot) }) }
  dropHeld (all: boolean): void { this.act('Drop', ({ client: { player } }) => { const { mainhand } = player.equipment; return mainhand && player.toss(item => item === mainhand, all ? mainhand.count : 1) }) }
  respawn (): void { this.act('Respawn', ({ client: { player } }) => { player.respawn() }) }

  // The open screen

  openInventory (): void { this.act('Inventory', async ({ client }) => { await client.openInventory() }) }
  closeScreen (): void { this.act('Close', ({ client: { pointer, state } }) => { if (state.screen.window) pointer.leave() }) }
  desk (name: string, does: (desk: Panels['desk'], client: Client) => void): void { this.act(name, ({ client, panels }) => { if (client.state.screen.window) does(panels.desk, client) }) }

  // The panels

  run (task: Task): void { void this.game?.tasks.run(task) }
  cancelTask (): void { this.game?.tasks.cancel() }
  watchDebug (on: boolean): void {
    this.debugs = on
    if (this.game) this.game.panels.debugs = on
  }
  command (line: string): void { this.game?.server.command(line.replace(/[\r\n]+/g, ' ').replace(/^\//, '')) }

  /** What can not be done is told, and the player plays on. */
  private act (task: string, does: (game: Game) => unknown): void {
    const { game } = this
    if (!game) return
    void (async () => { await does(game) })().catch((error: unknown) => { this.tell('task', { task, state: 'failed', text: (error as Error).message }) })
  }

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
        const icons = readIcons(version), connection = connect({ host: '127.0.0.1', port: server.port, version, username: PLAYER, ...server.connection }), packets = new Packets(connection)
        const client = await new Client(connection, version, { physics: new BedrockPhysicsEngine(), chunkCache: cache }).join({ signal })
        try {
          const ended = new Promise<string | undefined>(resolve => {
            client.events.on('disconnect', ({ error }) => { resolve(error.message) })
            signal.addEventListener('abort', () => { resolve(undefined) }, { once: true })
          })
          this.say({ stage: 'playing', version })
          this.game = {
            client,
            server,
            feed: new Feed(client, this.tell),
            walks: new Walks(client, this.tell),
            hands: new Hands(client),
            panels: new Panels(client, this.tell, icons, packets),
            tasks: new Tasks(client, result => { this.tell('task', result) })
          }
          this.game.panels.debugs = this.debugs
          message = await ended
        } finally {
          this.game?.tasks.cancel()
          this.game?.walks.close()
          this.game?.panels.stop()
          this.game?.feed.stop()
          this.game = undefined
          client.disconnect()
        }
      } finally { await server.stop() }
    } catch (error) {
      if (!signal.aborted) message = (error as Error).message
    }
    this.say({ stage: 'out', ...(message && { message }) })
  }
}
