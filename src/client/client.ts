// A player on a server: the connection, the state, and the 5-phase tick loop.
// Server packets wait in a FIFO queue; each 50 ms tick:
//   1. drains queued server packets into state (and notifies the optional physics engine),
//   2. runs pre-physics input hooks and latches hardware input (keys, edges, camera delta),
//   3. steps the optional physics engine,
//   4. runs outbound systems (player input / digging, chunk requests, custom systems),
//   5. flushes problems and wakes waiters.
import { ActionError } from '../errors.ts'
import { syncPrediction, writePrediction } from './systems/prediction-sync.ts'
import { createSounds } from './systems/sounds.ts'
import { createVehicle } from './systems/vehicle.ts'
import { Chat } from './chat.ts'
import { RealClock, type Clock } from './clock.ts'
import { Commands } from './commands.ts'
import { connect, connectThrough, type Connection, type ConnectionOptions } from './connection.ts'
import { Forms } from './forms.ts'
import { Input } from './input.ts'
import { Interaction } from './interaction.ts'
import { STONECUTTER } from '../actions/slots.ts'
import { askForMap } from '../protocol/codecs/maps.ts'
import { wantedMaps } from '../state/maps.ts'
import { Writing } from './writing.ts'
import { Inventory } from './inventory.ts'
import { Pointer } from './pointer.ts'
import { Entities } from './entities.ts'
import { Events } from './events.ts'
import { Player } from './player.ts'
import { Players } from './players.ts'
import { Internals } from './internals.ts'
import { Packs } from './packs.ts'
import { Recipes } from './recipes.ts'
import { Screens } from './screens.ts'
import { StackRequests } from './stack-requests.ts'
import { askForChunks } from './systems/chunks.ts'
import { sendInput, sendMoves, wearTool } from './systems/input.ts'
import { createMining } from './systems/mine.ts'
import { death } from './systems/death.ts'
import { sleep, wakeUp } from './systems/sleep.ts'
import { LOADING, travel, waitsSilently, type Loading } from './systems/travel.ts'
import { WaitQueue, type Wait } from './waiter.ts'
import { World } from './world.ts'
import { BedrockPhysicsEngine } from '../physics/bedrock.ts'
import type { PhysicsEngine } from '../physics/types.ts'
import { answerBar } from '../protocol/codecs/boss_event.ts'
import { mismatch } from '../protocol/codecs/inventory_transaction.ts'
import { clearAimAssist } from '../protocol/codecs/client_camera_aim_assist.ts'
import { screenClosed } from '../protocol/codecs/data_driven_ui.ts'
import { modalFormResponse } from '../protocol/codecs/modal_form_response.ts'
import { npcRequest } from '../protocol/codecs/npc_request.ts'
import { movePlayer } from '../protocol/codecs/move_player.ts'
import { loadingScreens } from '../protocol/codecs/serverbound_loading_screen.ts'
import type { BlockFace } from '../protocol/enums.ts'
import type { PacketsOut, Vec3 } from '../protocol/packets.ts'
import type { PacketIn } from '../protocol/wire.ts'
import { screenOf, type ScreenKind, type ScreenOf } from '../screens/index.ts'
import { applyPacket } from '../state/handlers/index.ts'
import { endUse } from '../state/using.ts'
import { latchInput } from '../state/input.ts'
import { createGlobals, createState, type ClientState } from '../state/state.ts'

/** 15 minutes, in ticks. */
const SIGN_IN = 15 * 60 * 20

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
  /** Optional physics simulator stepped each tick after inbound packets and input latching. */
  physics?: PhysicsEngine | undefined
  /** When set, sends client_cache_status during spawn handshake to enable or disable the chunk blob cache. */
  chunkCache?: boolean | undefined
  /** When another dimension is loaded: when its column is there, if it is not given. */
  loading?: Partial<Loading> | undefined
  /** The time in ms, for what does not go by the ticks: 50 ms a tick when it is not given. */
  time?: (() => number) | undefined
}

/** For `Client.connect`, which has physics of its own. */
export type ConnectOptions = Omit<ClientOptions, 'physics'> & { physics?: PhysicsEngine | false | undefined }

/** Runs in each tick, when the packets of the server are in the state. */
export type System = () => void

export class Client {
  readonly version: string
  readonly clock: Clock
  readonly limits: ClientLimits
  readonly state: ClientState
  /** What the player is and does. */
  readonly player: Player
  readonly world: World
  readonly inventory: Inventory
  /** What can be crafted, and what it takes. */
  readonly recipes: Recipes
  readonly input: Input
  readonly stacks: StackRequests
  readonly pointer: Pointer
  readonly commands: Commands
  readonly chat: Chat
  readonly players: Players
  readonly entities: Entities
  readonly events: Events
  readonly forms: Forms
  readonly packs: Packs
  readonly writing: Writing
  /** The server has let the player into the world. */
  spawned = false
  /** Why the connection has ended. */
  closed?: ActionError
  /** Packets that could not be read, as minecraft-data describes them wrongly, and what a handler has failed at. */
  readonly problems: Error[] = []

  private readonly connection: Connection
  private readonly chunkCache: boolean | undefined
  private readonly loading: Loading
  /** For the client itself, and not for who uses it. */
  readonly internals: Internals
  private readonly mine: () => void
  private readonly sounds: () => () => void
  private readonly vehicle: () => void
  private readonly packets: PacketIn[] = []
  private readonly systems: System[] = []
  private readonly waiters = new WaitQueue()
  private readonly stopTicking: () => void
  private handshaked = false

  constructor (connection: Connection, version: string, { clock = new RealClock(), limits, physics, chunkCache, loading, time }: ClientOptions = {}) {
    this.connection = connection
    this.version = version
    this.clock = clock
    this.internals = new Internals(this.waiters, time ?? (() => Number(this.state.player.tick) * 50), physics)
    this.chunkCache = chunkCache
    this.loading = { ...LOADING, ...loading }
    this.limits = { spawn: 600, answer: 100, click: 20, clickAgain: 6, ...limits }
    this.state = createState(createGlobals(version))
    physics?.attach?.(this.state)
    this.mine = createMining(this)
    this.world = new World(this)
    this.sounds = createSounds(this)
    this.vehicle = createVehicle(this)
    this.inventory = new Inventory(this)
    this.recipes = new Recipes(this)
    this.input = new Input(this)
    this.internals.interaction = new Interaction(this)
    this.player = new Player(this)
    this.stacks = new StackRequests(this)
    this.internals.screens = new Screens(this)
    this.pointer = new Pointer(this)
    this.commands = new Commands(this)
    this.chat = new Chat(this)
    this.players = new Players(this)
    this.entities = new Entities(this)
    this.events = new Events(this)
    this.forms = new Forms(this)
    this.packs = new Packs(this)
    this.writing = new Writing(this)
    this.addSystem(() => askForChunks(this))
    connection.on('packet', ({ data }) => {
      this.packets.push(data)
      if (data.name === 'add_entity') this.internals.interaction.comes(data.params)
      if (data.name === 'play_status' && data.params.status === 'player_spawn') this.handshake()
    })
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

  /** Joins a server and waits until the player can act, at most `limits.spawn` ticks: 30 seconds, or 15 minutes with an account, as somebody may have to sign in. The player falls, walks and is pushed as in the game: not with `physics: false`. */
  static async connect ({ clock, limits, physics = new BedrockPhysicsEngine(), chunkCache, loading, time, signal, ...options }: ConnectionOptions & ConnectOptions & Pick<Wait, 'signal'>): Promise<Client> {
    const signsIn = options.realm !== undefined || options.offline === false, connection = options.proxy === undefined ? connect(options) : await connectThrough(options, signal)
    return await new Client(connection, options.version, { clock, limits: signsIn ? { spawn: SIGN_IN, ...limits } : limits, physics: physics || undefined, chunkCache, loading, time }).join({ signal })
  }

  /** Waits until the player is in the world. */
  async join ({ ticks = this.limits.spawn, signal }: Wait = {}): Promise<this> {
    try {
      await this.until(() => this.spawned, 'the spawn', { ticks, signal })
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

  openInventory (wait?: Wait): Promise<ScreenOf<'inventory'>> { return this.internals.screens.openInventory(wait) }
  /** Clicks a block and gives its screen: `openBlock(at, 'anvil')`. A `container` is any screen. */
  openBlock<Kind extends ScreenKind> (position: Vec3, kind: Kind, options?: Wait & { face?: BlockFace }): Promise<ScreenOf<Kind>> { return this.internals.screens.openBlock(position, kind, options) }
  openEntity<Kind extends ScreenKind> (entityId: bigint, kind: Kind, wait?: Wait): Promise<ScreenOf<Kind>> { return this.internals.screens.openEntity(entityId, kind, wait) }
  /** The screen that is open, to work with; an error when it is another one. */
  screen<Kind extends ScreenKind> (kind: Kind): ScreenOf<Kind> { return screenOf(this, kind) }
  /** Closes whatever is open. What the cursor and the slots of a workstation have goes back to the player, or on the ground if there is no room. */
  closeScreen (wait?: Wait): Promise<void> { return this.internals.screens.close(wait) }

  // Time

  /** The work of a tick, done now. The clock calls it; a test can do so too. */
  step (): void {
    // 1. Drain inbound server packets in FIFO order
    this.takePackets()
    if (this.state.player.dead) this.rest()
    else this.act()
    // 4. Run remaining outbound systems
    for (const system of this.systems) {
      try { system() } catch (error) { this.problems.push(error as Error) }
    }
    // 5. Flush problems, tell what has happened and wake waiters
    this.problems.push(...this.state.problems.splice(0))
    this.internals.events.notify()
    this.waiters.notify()
  }

  /** The tick of who is dead: no input. */
  private rest (): void {
    travel(this, this.loading)
    death(this)
    this.state.player.tick++
  }

  private act (): void {
    if (this.spawned) {
      syncPrediction(this)
      this.internals.interaction.pointAtNew()
    }
    // 2. Run pre-physics steering hooks and latch hardware input
    if (this.spawned) wakeUp(this)
    this.internals.pointer.lift()
    if (this.spawned) {
      // a key that is held does its work before the client says what is in the hand, but not until 1.19.0
      if (this.state.globals.version.protocol < 534 || (!this.internals.interaction.isTrying && !this.state.input.attack)) this.internals.interaction.hold()
      this.internals.interaction.eat()
    }
    this.internals.input.runTickHooks()
    if (this.spawned) this.internals.interaction.build()
    const latched = latchInput(this.state.input)
    endUse(this.state)
    // 3. Step optional physics engine & send player input
    if (this.spawned) {
      travel(this, this.loading)
      death(this)
      sleep(this)
      this.mine()
      wearTool(this)
      this.internals.interaction.hold()
    }
    this.internals.pointer.finish()
    if (this.spawned) {
      const heard = this.internals.physics && this.sounds()
      const simulated = this.internals.physics?.step(this.state, latched)
      sendMoves(this, simulated?.input_data)
      heard?.()
      this.vehicle()
      if (this.state.player.travel && waitsSilently(this.state)) this.state.player.tick++
      else sendInput(this, latched, simulated)
      this.internals.interaction.point()
      writePrediction(this)
    }
  }

  /** Waits for the next tick: what came before it is in the state then. */
  tick (): Promise<void> { return this.wait(1) }

  wait (ticks: number, { signal }: Pick<Wait, 'signal'> = {}): Promise<void> { return this.waiters.wait(ticks, signal) }

  /** Waits until `test` gives a value: it is tried now, and in each of the next `ticks` ticks, `limits.answer` when it is not given. */
  until<T> (test: () => T | undefined | false | null, what: string, { ticks = this.limits.answer, signal }: Wait = {}): Promise<T> {
    return this.waiters.until(test, what, ticks, signal)
  }

  /** The screen of a villager that is killed closes by itself. */
  private leaveTrader (entityId: bigint): void {
    const { window } = this.state.screen
    if (window?.type === 'trading' && window.entityId === entityId) this.pointer.leave()
  }

  private takePackets (): void {
    const heard = new Set<bigint>()
    for (const packet of this.packets.splice(0)) {
      this.internals.physics?.beforePacket?.(packet)
      applyPacket(this.state, packet)
      this.internals.events.hears(packet)
      // in its place among the slots that the server says
      if (packet.name === 'item_stack_response') this.internals.stacks.settle()
      this.internals.physics?.handlePacket?.(packet)
      if (packet.name === 'animate' && packet.params.action_id === 'swing_arm' && BigInt(packet.params.runtime_entity_id) === this.state.player.entityId) this.internals.interaction.swings(packet.params.swing_source)
      if (packet.name === 'entity_event' && packet.params.event_id === 'death_animation') this.leaveTrader(BigInt(packet.params.runtime_entity_id))
      if (packet.name === 'set_entity_link' && packet.params.link.type !== 0 && packet.params.link.rider_entity_id === this.state.player.uniqueId && this.state.globals.version.tellsLinks === 'both') this.send('set_entity_link', { link: { ...packet.params.link, angular_velocity: 0 } })
      if (packet.name === 'set_entity_data') heard.add(BigInt(packet.params.runtime_entity_id))
    }
    if (this.spawned) this.internals.interaction.heard(heard)
    for (const boss of this.state.player.bosses.splice(0)) this.send('boss_event', answerBar(this.state.player, boss))
    this.internals.pointer.tellStones(this.state.inventory.at(STONECUTTER.input)?.name, true)
    if (this.state.inventory.mismatch) this.send('inventory_transaction', mismatch(this.state.globals))
    this.state.inventory.mismatch = false
    if (this.state.screen.virtual?.asked) this.internals.screens.closeVirtual()
    for (const id of wantedMaps(this.state)) this.send('map_info_request', askForMap(id))
    for (const { id, reason } of this.state.forms.owed.splice(0)) this.send('modal_form_response', modalFormResponse(this.state.globals, { formId: id, cancelReason: reason }))
    for (const answer of this.state.forms.spoken.splice(0)) this.send('npc_request', npcRequest(answer))
    for (const gone of this.state.forms.gone.splice(0)) this.send('serverbound_data_driven_screen_closed', screenClosed(gone, !gone.left))
    this.internals.interaction.release(this.state.player.tick)
  }

  /** Vanilla spawn handshake: runs on play_status player_spawn (or spawn if no play_status was sent). */
  private handshake (): void {
    if (this.handshaked) return
    this.handshaked = true
    this.takePackets()
    if (this.chunkCache !== undefined) this.send('client_cache_status', { enabled: this.chunkCache })
    if (this.state.globals.version.legacyMoveReport) {
      const { player } = this.state
      this.send('move_player', movePlayer(this.state))
      player.lastReported = { position: player.position, pitch: player.rotation.pitch, yaw: player.rotation.yaw, onGround: player.onGround }
    }
    const screens = loadingScreens(this.state.globals)
    const aim = clearAimAssist(this.state.globals, this.state.input.aimAssist)
    if (screens[0]) this.send('serverbound_loading_screen', screens[0])
    if (aim) this.send('client_camera_aim_assist', aim)
    if (screens[1]) this.send('serverbound_loading_screen', screens[1])
  }

  /** The spawn does not wait for the tick: the server refuses requests until the loading screen has ended. */
  private enter (): void {
    this.handshake()
    this.spawned = true
  }

  /** What has come before the end still counts. */
  private end (reason: string): void {
    if (this.closed) return
    this.stopTicking()
    this.internals.input.dispose()
    this.takePackets()
    this.closed = new ActionError('disconnected', reason)
    this.internals.events.notify()
    this.internals.events.tell('disconnect', { error: this.closed })
    this.waiters.close(this.closed)
  }
}
