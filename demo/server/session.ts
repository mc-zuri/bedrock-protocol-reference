// One player on one server: from the login to the logout.
import { connectThrough } from '../../src/client/connection.ts'
import { BedrockPhysicsEngine, Client, type HotbarSlot } from '../../src/index.ts'
import type { FormAnswer, GameMode, Key, Login, Setup, Status, Task, Vec, WalkOptions } from '../shared/messages.ts'
import { startDedicated } from './dedicated.ts'
import { Feed, type Tell } from './feed.ts'
import { answerForm } from './forms.ts'
import { Hands } from './hands.ts'
import { readIcons, readPictures } from './items.ts'
import { Packets } from './packets.ts'
import { Panels } from './panels.ts'
import { lookUp, realmOf } from './remote.ts'
import type { Running } from './running.ts'
import { Setups } from './setups.ts'
import { Tasks } from './tasks.ts'
import { Walks } from './walks.ts'
import { startInternal } from './worlds/internal.ts'
import { startProxy } from './worlds/proxy.ts'
import { SavedWorld } from './worlds/saved.ts'
import { grid, saved } from './worlds/source.ts'

const PLAYER = 'Player'
/** A sign-in takes a while: 15 minutes, in ticks. */
const SIGN_IN = 15 * 60 * 20

/** The parts of a game that listen to the page. */
interface Game { client: Client, server: Running, feed: Feed, walks: Walks, hands: Hands, panels: Panels, tasks: Tasks, setups: Setups }

export class Session {
  private readonly tell: Tell
  private status: Status = { stage: 'out' }
  private leaving = new AbortController()
  private work: Promise<void> = Promise.resolve()
  private game: Game | undefined
  /** The debug panel is open: also before the game begins. */
  private debugs = false
  private eats = false

  private answered: ((answer: boolean | number) => void) | undefined

  constructor (tell: Tell) { this.tell = tell }

  get isOut (): boolean { return this.status.stage === 'out' }
  answer (answer: boolean | number): void { this.answered?.(answer) }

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
  leaveCredits (): void { this.act('Credits', ({ client: { player } }) => { player.leaveCredits() }) }

  // The open screen

  openInventory (): void { this.act('Inventory', async ({ client }) => {
    const { riding } = client.state.player
    // a horse opens as the inventory of who sits on it
    if (riding && /horse|donkey|mule|llama|camel|chest_boat/.test(client.entities.get(riding.entityId)?.type ?? '')) await client.openEntity(riding.entityId, 'container')
    else await client.openInventory()
  }) }
  closeScreen (): void { this.act('Close', ({ client: { pointer, state } }) => { if (state.screen.window) pointer.leave() }) }
  desk (name: string, does: (desk: Panels['desk'], client: Client) => void): void { this.act(name, ({ client, panels }) => { if (client.state.screen.window) does(panels.desk, client) }) }

  // The forms of the server

  answerForm (key: string, answer: FormAnswer | null): void { this.act('Form', ({ client }) => { answerForm(client, key, answer) }) }
  openSettings (): void { this.act('Settings', ({ client }) => { client.forms.openSettings() }) }

  // The panels

  run (task: Task): void { void this.game?.tasks.run(task) }
  openStructure (name: string, file: ArrayBuffer): void { this.act('Open', ({ tasks }) => { tasks.open(name, new Uint8Array(file)) }) }
  cancelTask (): void { this.game?.tasks.cancel() }
  eatWhenHungry (on: boolean): void {
    this.eats = on
    this.game?.tasks.eatWhenHungry(on)
  }
  watchDebug (on: boolean): void {
    this.debugs = on
    if (this.game) this.game.panels.debugs = on
  }
  setup (setup: Setup): void { void this.game?.setups.run(setup) }
  give (item: string, count: number): void { this.act('Give', ({ setups }) => { setups.give(item, count) }) }
  gameMode (mode: GameMode): void { this.act('Game mode', ({ setups }) => { setups.gameMode(mode) }) }
  command (line: string): void { this.act('Console', ({ server }) => { server.command(line.replace(/[\r\n]+/g, ' ').replace(/^\//, '')) }) }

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

  /** Asks the page, and waits for its answer. */
  private async question (question: string, signal: AbortSignal, choices?: string[]): Promise<boolean | number> {
    const before = this.status
    this.say({ ...before, question, ...(choices && { choices }) })
    try {
      return await new Promise<boolean | number>((resolve, reject) => {
        this.answered = resolve
        signal.addEventListener('abort', () => { reject(new Error('The login was cancelled')) }, { once: true })
      })
    } finally {
      this.answered = undefined
      this.say(before)
    }
  }

  /** The server that was chosen, with the proxy in front of it. */
  private async start ({ version, hashes, target, save }: Login, signal: AbortSignal): Promise<Running> {
    if (target.kind === 'internal') {
      const world = target.world === undefined ? undefined : SavedWorld.open(target.world)
      return startInternal({ version: world?.info.version ?? version, hashes, source: (registry, Column) => world ? saved(world, registry, Column) : grid(registry, Column) })
    }
    const ask = { say: (message: string, link?: string) => { this.say({ ...this.status, message, ...(link && { link }) }) }, confirm: async (question: string) => await this.question(question, signal) === true, choose: async (question: string, choices: string[]) => Number(await this.question(question, signal, choices)), signal }
    if (target.kind === 'realm') return realmOf(target, version, ask)
    const server = await (target.kind === 'dedicated' ? startDedicated(version, hashes, target) : lookUp(target, version, ask))
    if (save === undefined) return server
    try {
      return await startProxy(server, SavedWorld.forSaving(save, server.connection.version))
    } catch (error) {
      await server.stop()
      throw error
    }
  }

  private async play (login: Login, signal: AbortSignal): Promise<void> {
    const { cache, target, save } = login, signIn = target.kind === 'realm' || (target.kind === 'remote' && target.signIn)
    let message: string | undefined
    try {
      this.say({ stage: 'server', message: target.kind === 'remote' ? 'Looking for the server…' : 'Starting the server…' })
      const server = await this.start(login, signal), { version } = server.connection
      try {
        signal.throwIfAborted()
        this.say({ stage: 'joining', version })
        const icons = readIcons(version), connection = await connectThrough({ ...server.connection, username: PLAYER }, signal), packets = new Packets(connection)
        const client = await new Client(connection, version, { physics: new BedrockPhysicsEngine(), chunkCache: cache }).join({ signal, ...(signIn && { ticks: SIGN_IN }) })
        try {
          const ended = new Promise<string | undefined>(resolve => {
            client.events.on('disconnect', ({ error }) => { resolve(error.message) })
            signal.addEventListener('abort', () => { resolve(undefined) }, { once: true })
          })
          this.say({ stage: 'playing', version })
          this.game = {
            client,
            server,
            feed: new Feed(client, this.tell, () => server.problems ?? []),
            walks: new Walks(client, this.tell),
            hands: new Hands(client),
            setups: new Setups(client, line => { server.command(line) }, result => { this.tell('task', result) }, signal, PLAYER),
            panels: new Panels(client, this.tell, icons, packets, readPictures(version)),
            tasks: new Tasks(client, result => { this.tell('task', result) }, signIn || save !== undefined ? undefined : async (username, stop) =>
              new Client(await connectThrough({ ...server.connection, username }, stop), version, { physics: new BedrockPhysicsEngine(), chunkCache: cache }).join({ signal: stop }))
          }
          if (target.kind === 'dedicated') void this.game.setups.all(target.setups)
          this.game.panels.debugs = this.debugs
          this.game.tasks.eatWhenHungry(this.eats)
          message = await ended
        } finally {
          this.game?.tasks.cancel()
          this.game?.tasks.eatWhenHungry(false)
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
