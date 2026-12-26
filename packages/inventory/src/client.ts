// A player that stands still: it opens blocks and entities, and changes inventories with item stack requests.
// The client only sends and waits. Handlers take what the server says into the state, and packets and actions are made
// from the state: each of these can be used and tested without a client.
import { draftOf, LENT, type ActionArgs, type ActionName } from './actions/index.ts'
import { add, connect, middleOf, RealClock, rotationTo, type Clock, type Connection, type ConnectionOptions, type PacketsOut, type Vec3, type WindowType } from '@bedrock-reference/core'
import { accept, type Draft } from './draft.ts'
import { handlePacket } from './handlers/index.ts'
import type { Inventory, Match, Place } from './inventory.ts'
import { ItemCodec } from './items.ts'
import * as packets from './packets/index.ts'
import type { Response } from './requests.ts'
import { resultName } from './results.ts'
import { blockKey, createState, type Context, type State, type Window } from './state.ts'
import { versionInfo } from './version.ts'

export class RequestError extends Error {
  readonly status: number

  constructor (status: number, draft: Draft) {
    super(`The server refused ${typesOf(draft)}: ${resultName(status)}`)
    this.status = status
  }
}

/** The server has not done in time what the client has waited for. */
export class TimeoutError extends Error {}

/** How long the client waits, in ticks. */
export interface Limits {
  /** To be in the world. */
  spawn: number
  /** For the answer to a request, and for a screen to open or close. */
  answer: number
  /** For any answer to a click on a block. */
  click: number
  /** Until it clicks a block again: the server ignores a click that repeats another one too soon. */
  clickAgain: number
}

export const LIMITS: Readonly<Limits> = { spawn: 600, answer: 100, click: 20, clickAgain: 6 }

export interface ClientOptions {
  /** 50 ms a tick when it is not given; a test gives a ManualClock. */
  clock?: Clock
  limits?: Partial<Limits>
  /** What is known already: it is changed from now on. */
  state?: State
}

/** Screens whose slots are the player's own: the server sends no contents when they open. */
const UI_SCREENS: ReadonlySet<WindowType> = new Set<WindowType>(['inventory', 'workbench', 'anvil', 'enchantment', 'beacon', 'loom', 'grindstone', 'stonecutter', 'cartography', 'smithing_table', 'trading'])
const typesOf = (draft: Draft) => draft.actions.map(a => a.type).join(', ')

export class InventoryClient {
  readonly state: State
  readonly context: Context
  readonly clock: Clock
  readonly limits: Limits
  closed?: Error
  /** Packets that could not be read: minecraft-data describes them wrongly. */
  readonly unread: Error[] = []

  private readonly connection: Connection
  private readonly checks = new Set<() => void>()
  private turn: Promise<unknown> = Promise.resolve()
  private stopTicking?: () => void

  constructor (connection: Connection, version: string, { clock = new RealClock(), limits, state = createState() }: ClientOptions = {}) {
    this.connection = connection
    this.state = state
    this.clock = clock
    this.limits = { ...LIMITS, ...limits }
    const info = versionInfo(version)
    this.context = { version: info, items: new ItemCodec(info) }
    connection.on('packet', ({ data }) => {
      handlePacket(data, this.state, this.context)
      this.check()
    })
    connection.on('disconnect', ({ reason = '', message = '' }) => this.end(`Disconnected: ${reason} ${message}`))
    connection.on('kick', ({ message = '' }) => this.end(`Kicked: ${message}`))
    connection.on('error', error => {
      if (/^Read error/.test(error.message)) this.unread.push(error)
      else this.end(error.message)
    })
    connection.on('close', () => this.end('The connection is closed'))
  }

  /** Joins a server and waits until the player can act. */
  static async connect ({ clock, limits, state, ...options }: ConnectionOptions & ClientOptions): Promise<InventoryClient> {
    const connection = connect(options)
    const client = new InventoryClient(connection, options.version, { ...(clock && { clock }), ...(limits && { limits }), ...(state && { state }) })
    let spawned = false
    connection.on('spawn', () => { spawned = true; client.check() })
    try {
      await client.until(() => spawned, 'the spawn', client.limits.spawn)
    } catch (error) {
      connection.close()
      throw error
    }
    client.start()
    return client
  }

  get inventory (): Inventory { return this.state.inventory }
  get window (): Window | undefined { return this.state.window }

  /** The player is in the world: from now on it sends its input every tick, as the server expects. */
  start (): void {
    for (const screen of packets.loadingScreens(this.context)) this.send('serverbound_loading_screen', screen)
    this.stopTicking ??= this.clock.onTick(() => { if (!this.closed) this.sendInput() })
  }

  disconnect (): void {
    this.end('The client has left')
    this.connection.close()
  }

  private end (reason: string): void {
    this.closed ??= new Error(reason)
    this.stopTicking?.()
    this.check()
  }

  send<Name extends keyof PacketsOut> (name: Name, params: PacketsOut[Name]): void {
    if (this.closed) throw this.closed
    this.connection.queue(name, params)
  }

  private sendInput (): void {
    this.send('player_auth_input', packets.playerAuthInput(this.state, this.context))
    this.state.tick++
    this.state.teleported = false
  }

  // Time

  /** Waits until `test` gives a value: it is tried after each packet, for `ticks` ticks. */
  until<T> (test: () => T | undefined | false | null, what: string, ticks = this.limits.answer): Promise<T> {
    return new Promise((resolve, reject) => {
      let left = ticks
      const done = () => { stop(); this.checks.delete(check) }
      const check = () => {
        const value = test()
        if (value) { done(); resolve(value) } else if (this.closed) { done(); reject(this.closed) }
      }
      const stop = this.clock.onTick(() => {
        if (--left <= 0) { done(); reject(new TimeoutError(`Waited ${ticks} ticks for ${what}`)) }
      })
      this.checks.add(check)
      check()
    })
  }

  wait (ticks: number): Promise<void> {
    return new Promise(resolve => {
      let left = ticks
      const stop = this.clock.onTick(() => { if (--left <= 0) { stop(); resolve() } })
    })
  }

  private check (): void { for (const check of [...this.checks]) check() }

  // Requests

  /**
   * Sends one item stack request and waits for the answer. Requests go one after the other, so that `make` sees the
   * stack ids of the answer before it. The inventory changes when the server has accepted.
   */
  request (make: () => Draft): Promise<Response> {
    const run = async (): Promise<Response> => {
      const { state } = this
      const draft = make()
      this.send('item_stack_request', packets.itemStackRequest(draft))
      state.lastRequest = draft.id
      const response = await this.until(() => state.responses.get(draft.id), `the answer to ${typesOf(draft)}`)
      state.responses.delete(draft.id)
      if (response.status !== 0) throw new RequestError(response.status, draft)
      accept(state, draft, response)
      return response
    }
    const result = this.turn.then(run)
    this.turn = result.catch(() => {})
    return result
  }

  /** Does one of the actions. */
  act<Name extends ActionName> (name: Name, args: ActionArgs<Name>): Promise<Response> {
    return this.request(() => draftOf(name, args, this.state, this.context))
  }

  /** Moves items between any two slots of the open screen. */
  move (from: Place, to: Place, count?: number): Promise<Response> { return this.act('move', { from, to, count }) }
  swap (from: Place, to: Place): Promise<Response> { return this.act('swap', { from, to }) }
  drop (from: Place, count?: number): Promise<Response> { return this.act('drop', { from, count }) }

  /** Moves an item of the player into a slot of the open screen. */
  put (match: Match, to: Place, count?: number): Promise<Response> {
    return this.request(() => draftOf('move', { from: this.inventory.require(match, count), to, count }, this.state, this.context))
  }

  /** Moves everything in a slot to an empty slot of the player, and gives that slot. */
  take (from: Place): Promise<Place> { return this.toEmpty(to => this.move(from, to)) }

  /** Does something with an empty slot of the player, and gives that slot. */
  async toEmpty (act: (to: Place) => Promise<unknown>): Promise<Place> {
    const to = this.inventory.requireEmpty()
    await act(to)
    return to
  }

  // Screens

  openInventory (): Promise<Window> {
    return this.open(() => this.send('interact', packets.openInventory(this.state)), 'the inventory')
  }

  /** Clicks a block that has a screen; `face` is 0 to 5: down, up, north, south, west, east. */
  openBlock (position: Vec3, face = 1): Promise<Window> {
    return this.open(async () => {
      const block = packets.blockAt(this.state, position)
      this.clickBlock(position, face)
      // A click must name the block. The server answers one that does not with the right block: then it is clicked again.
      try {
        await this.until(() => this.window || packets.blockAt(this.state, position) !== block, 'an answer to the click', this.limits.click)
      } catch (error) {
        if (!(error instanceof TimeoutError)) throw error
      }
      if (this.window) return
      await this.wait(this.limits.clickAgain)
      if (!this.window) this.clickBlock(position, face)
    }, `the block at ${blockKey(position)}`)
  }

  /** Clicks an entity: a villager, a chest minecart, or a tamed horse that the player rides. */
  openEntity (entityId: bigint): Promise<Window> {
    return this.open(() => this.clickEntity(entityId), `the entity ${entityId}`)
  }

  private async open (click: () => void | Promise<void>, what: string): Promise<Window> {
    await this.close()
    await click()
    const window = await this.until(() => this.window, `${what} to open`)
    if (!UI_SCREENS.has(window.type)) await this.until(() => window.filled, `the contents of ${what}`)
    return window
  }

  /** Closes the screen. What the cursor and the slots of a workstation have goes back to the player, or on the ground if there is no room. */
  async close (): Promise<void> {
    const { window } = this
    if (!window) return
    for (const from of LENT) {
      if (this.window !== window) return
      if (this.inventory.at(from)) await this.act('putBack', { from })
    }
    this.send('container_close', packets.containerClose(window))
    await this.until(() => this.window !== window, `${window.type} to close`)
  }

  /** Uses the item in the hand on a block. */
  clickBlock (position: Vec3, face = 1): void {
    const at = middleOf(face)
    this.lookAt(add(position, at))
    this.send('inventory_transaction', packets.clickBlock(this.state, this.context, { position, face, at }))
    const action = packets.interactBlock(this.state, this.context, { position, face })
    if (action) this.send('player_action', action)
  }

  clickEntity (entityId: bigint): void {
    const target = this.state.entities.get(entityId)
    if (target) this.lookAt(target.position)
    this.send('interact', packets.lookAtEntity(entityId))
    this.send('inventory_transaction', packets.clickEntity(this.state, this.context, entityId))
  }

  /** Uses the item in the hand in the air: it wears armor, for example. */
  useItem (): void { this.send('inventory_transaction', packets.clickAir(this.state, this.context)) }

  /** Takes a hotbar slot into the hand. */
  select (slot: number): void {
    this.send('mob_equipment', packets.selectSlot(this.state, this.context, slot))
    this.state.selected = slot
  }

  lookAt (point: Vec3): void {
    this.state.rotation = rotationTo(this.state.position, point)
    this.sendInput()
  }
}
