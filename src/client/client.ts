// A player on a server: the connection, the state, and the tick. The packets of the server wait in a queue; a tick
//   1. takes them into the state, in the order they came,
//   2. runs the systems: the client's own sends, first the player's input,
//   3. wakes whoever waits.
import { RealClock, type Clock } from './clock.ts'
import { connect, type Connection, type ConnectionOptions } from './connection.ts'
import { Interaction } from './interaction.ts'
import { Inventory } from './inventory.ts'
import { Screens } from './screens.ts'
import { StackRequests } from './stack-requests.ts'
import { askForChunks } from './systems/chunks.ts'
import { sendInput } from './systems/input.ts'
import { WaitQueue } from './waiter.ts'
import { World } from './world.ts'
import { loadingScreens } from '../protocol/codecs/serverbound_loading_screen.ts'
import type { BlockFace } from '../protocol/enums.ts'
import type { PacketsOut, Vec3 } from '../protocol/packets.ts'
import type { PacketIn } from '../protocol/wire.ts'
import type { ScreenKind, ScreenOf } from '../screens/index.ts'
import { applyPacket } from '../state/handlers/index.ts'
import { createGlobals, createState, type ClientState } from '../state/state.ts'

/** How long the client waits, in ticks. */
export interface ClientLimits {
  /** To be in the world. */
  spawn: number
  /** For the answer to a request, for a screen to open or close, and for anything else that does not say how long. */
  answer: number
  /** For any answer to a click on a block. */
  click: number
  /** Until a block is clicked again: the server ignores a click that repeats another one too soon. */
  clickAgain: number
}

export interface ClientOptions {
  /** 50 ms a tick when it is not given; a test gives a ManualClock. */
  clock?: Clock | undefined
  limits?: Partial<ClientLimits> | undefined
}

/** Runs in each tick, when the packets of the server are in the state. */
export type System = () => void

export class Client {
  readonly version: string
  readonly clock: Clock
  readonly limits: ClientLimits
  readonly state: ClientState
  readonly world: World
  readonly inventory: Inventory
  readonly interaction: Interaction
  readonly stacks: StackRequests
  readonly screens: Screens
  /** The server has let the player into the world. */
  spawned = false
  /** Why the connection has ended. */
  closed?: Error
  /** Packets that could not be read, as minecraft-data describes them wrongly, and what a handler has failed at. */
  readonly problems: Error[] = []

  private readonly connection: Connection
  private readonly packets: PacketIn[] = []
  private readonly systems: System[] = []
  private readonly waiters = new WaitQueue()
  private readonly stopTicking: () => void

  constructor (connection: Connection, version: string, { clock = new RealClock(), limits }: ClientOptions = {}) {
    this.connection = connection
    this.version = version
    this.clock = clock
    this.limits = { spawn: 600, answer: 100, click: 20, clickAgain: 6, ...limits }
    this.state = createState(createGlobals(version))
    this.world = new World(this)
    this.inventory = new Inventory(this)
    this.interaction = new Interaction(this)
    this.stacks = new StackRequests(this)
    this.screens = new Screens(this)
    this.addSystem(() => { if (this.spawned) sendInput(this) })
    this.addSystem(() => askForChunks(this))
    connection.on('packet', ({ data }) => { this.packets.push(data) })
    connection.on('spawn', () => this.enter())
    connection.on('disconnect', ({ reason = '', message = '' }) => this.end(`Disconnected: ${reason} ${message}`))
    connection.on('kick', ({ message = '' }) => this.end(`Kicked: ${message}`))
    connection.on('error', error => {
      if (/^Read error/.test(error.message)) this.problems.push(error)
      else this.end(error.message)
    })
    connection.on('close', () => this.end('The connection is closed'))
    this.stopTicking = clock.onTick(() => this.step())
  }

  /** Joins a server and waits until the player can act. */
  static async connect ({ clock, limits, ...options }: ConnectionOptions & ClientOptions): Promise<Client> {
    return await new Client(connect(options), options.version, { clock, limits }).join()
  }

  /** Waits until the player is in the world. */
  async join (): Promise<this> {
    try {
      await this.until(() => this.spawned, 'the spawn', this.limits.spawn)
      return this
    } catch (error) {
      this.disconnect()
      throw error
    }
  }

  disconnect (): void {
    this.end('The client has left')
    this.connection.close()
  }

  [Symbol.dispose] (): void { this.disconnect() }

  [Symbol.asyncDispose] (): Promise<void> {
    this.disconnect()
    return Promise.resolve()
  }

  /** It runs in every tick from now on, after the ones that were added before it. */
  addSystem (system: System): void { this.systems.push(system) }

  send<Name extends keyof PacketsOut> (name: Name, params: PacketsOut[Name]): void {
    if (this.closed) throw this.closed
    this.connection.queue(name, params)
  }

  // Screens: each one has what can be done in it

  openInventory (): Promise<ScreenOf<'inventory'>> { return this.screens.openInventory() }
  /** Clicks a block and gives its screen: `openBlock(at, 'anvil')`. A `container` is any screen. */
  openBlock<Kind extends ScreenKind> (position: Vec3, kind: Kind, face?: BlockFace): Promise<ScreenOf<Kind>> { return this.screens.openBlock(position, kind, face) }
  openEntity<Kind extends ScreenKind> (entityId: bigint, kind: Kind): Promise<ScreenOf<Kind>> { return this.screens.openEntity(entityId, kind) }

  // Time

  /** The work of a tick, done now. The clock calls it; a test can do so too. */
  step (): void {
    this.takePackets()
    for (const system of this.systems) {
      try { system() } catch (error) { this.problems.push(error as Error) }
    }
    this.problems.push(...this.state.problems.splice(0))
    this.waiters.notify()
  }

  /** Waits for the next tick: what came before it is in the state then. */
  tick (): Promise<void> { return this.wait(1) }

  wait (ticks: number): Promise<void> { return this.waiters.wait(ticks) }

  /** Waits until `test` gives a value: it is tried now, and in each of the next `ticks` ticks. */
  until<T> (test: () => T | undefined | false | null, what: string, ticks = this.limits.answer): Promise<T> {
    return this.waiters.until(test, what, ticks)
  }

  private takePackets (): void { for (const packet of this.packets.splice(0)) applyPacket(this.state, packet) }

  /** The spawn does not wait for the tick: the server refuses requests until the loading screen has ended. */
  private enter (): void {
    this.takePackets()
    for (const screen of loadingScreens(this.state.globals)) this.send('serverbound_loading_screen', screen)
    this.spawned = true
  }

  /** What has come before the end still counts. */
  private end (reason: string): void {
    if (this.closed) return
    this.stopTicking()
    this.takePackets()
    this.closed = new Error(reason)
    this.waiters.close(this.closed)
  }
}
