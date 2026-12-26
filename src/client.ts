// A player that stands still: it opens blocks and entities, and changes inventories with item stack requests.
import { createRequire } from 'node:module'
import { setTimeout as sleep } from 'node:timers/promises'
import { Draft, Inventory, own, type Area, type Match, type Place } from './inventory.ts'
import { ItemCodec, type Item } from './items.ts'
import { readRecipes, type Recipe } from './recipes.ts'
import { RequestCodec, type Response } from './requests.ts'
import { resultName } from './results.ts'
import { versionInfo, type VersionInfo } from './version.ts'

export interface Vec3 { x: number, y: number, z: number }

/** The part of bedrock-protocol's client that is used here. */
export interface Connection {
  on: (event: string, listener: (...args: any[]) => void) => unknown
  queue: (name: string, params: any) => void
  close: () => void
}

/** An open screen. */
export interface Window {
  id: number | string
  type: string
  position?: Vec3
  /** Set when an entity was opened. */
  entityId?: bigint
  /** The numbers of container_set_data: the progress of a furnace or of a brewing stand. */
  data: Record<number, number>
}

export interface ConnectOptions { host: string, port: number, version: string, username?: string, offline?: boolean, [option: string]: unknown }

export class RequestError extends Error {
  readonly status: number

  constructor (status: number, draft: Draft) {
    super(`The server refused ${draft.actions.map(a => a.type).join(', ')}: ${resultName(status)}`)
    this.status = status
  }
}

const TICK = 50
const EYES = 1.62
/** The server ignores a click that repeats another one too soon. */
const CLICK_AGAIN = 300
const blockKey = ({ x, y, z }: Vec3) => `${x} ${y} ${z}`
/** By the name and by the number of the window: an inventory_transaction has the number in some versions. */
const AREAS: Record<string, Area> = { inventory: 'inventory', armor: 'armor', offhand: 'offhand', ui: 'ui', 0: 'inventory', 119: 'offhand', 120: 'armor', 124: 'ui' }
/** Screens whose slots are in the player's "ui" container: the server sends no contents when they open. */
const UI_SCREENS = new Set(['inventory', 'workbench', 'anvil', 'enchantment', 'beacon', 'loom', 'grindstone', 'stonecutter', 'cartography', 'smithing_table', 'trading'])
const DIRECTIONS: Vec3[] = [{ x: 0, y: -1, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 0, z: 1 }, { x: -1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }]

export class InventoryClient {
  readonly version: VersionInfo
  readonly items: ItemCodec
  readonly inventory = new Inventory()
  /** The open screen; the server allows requests only while there is one. */
  window?: Window
  /** Of the eyes. */
  position: Vec3 = { x: 0, y: 0, z: 0 }
  entityId = 0n
  /** The hotbar slot that is in the hand. */
  selected = 0
  gameMode = ''
  /** What the enchanting table offers, as in player_enchant_options. */
  enchantOptions: any[] = []
  /** What the opened villager offers: the recipes of update_trade's NBT. */
  offers: any[] = []
  /** Entities by runtime id. */
  readonly entities = new Map<bigint, { type: string, uniqueId: bigint, position: Vec3 }>()
  closed?: Error
  /** Packets that could not be read: minecraft-data describes them wrongly. */
  readonly unread: Error[] = []

  /** The runtime ids of the blocks that the server has updated. */
  private readonly blocks = new Map<string, number>()
  private readonly connection: Connection
  private readonly codec: RequestCodec
  private readonly responses = new Map<number, Response>()
  private readonly waiting = new Set<() => void>()
  private craftingData: any
  private knownRecipes?: Recipe[]
  private creativeContent: any[] = []
  private creativeItems?: Array<{ id: number, item: Item }>
  private contentOf?: number | string
  private lastRequest = 1
  private turn: Promise<unknown> = Promise.resolve()
  private ticker?: NodeJS.Timeout
  private tick = 0n
  private teleported = false
  private rotation = { pitch: 0, yaw: 0 }

  constructor (connection: Connection, version: string) {
    this.connection = connection
    this.version = versionInfo(version)
    this.items = new ItemCodec(this.version)
    this.codec = new RequestCodec(this.items)
    connection.on('packet', ({ data }: any) => this.receive(data.name, data.params))
    const end = (reason: string) => { this.closed ??= new Error(reason); clearInterval(this.ticker); this.wake() }
    connection.on('disconnect', (packet: any) => end(`Disconnected: ${packet.reason ?? ''} ${packet.message ?? ''}`))
    connection.on('kick', (packet: any) => end(`Kicked: ${packet.message}`))
    connection.on('error', (error: Error) => {
      if (/^Read error/.test(error.message)) this.unread.push(error)
      else end(error.message)
    })
    connection.on('close', () => end('The connection is closed'))
  }

  /** Joins a server and waits until the player can act. */
  static async connect (options: ConnectOptions): Promise<InventoryClient> {
    const { createClient } = createRequire(import.meta.url)('bedrock-protocol')
    const connection = createClient({ offline: true, username: 'Inventory', skipPing: true, ...options })
    const client = new InventoryClient(connection, options.version)
    let spawned = false
    connection.on('spawn', () => { spawned = true; client.wake() })
    try {
      await client.until(() => spawned, 'the spawn', 30_000)
    } catch (error) {
      connection.close()
      throw error
    }
    client.start()
    return client
  }

  /** The player is in the world: from now on it sends its input every tick, as the server expects. */
  start (): void {
    if (this.version.loadingScreen) for (const type of [1, 2]) this.send('serverbound_loading_screen', { type })
    this.ticker = setInterval(() => this.sendInput(), TICK)
  }

  disconnect (): void {
    clearInterval(this.ticker)
    this.closed ??= new Error('The client has left')
    this.connection.close()
  }

  send (name: string, params: any): void {
    if (this.closed) throw this.closed
    this.connection.queue(name, params)
  }

  /** Waits until `test` gives a value: it is tried after each packet. */
  until<T> (test: () => T | undefined | false | null, what: string, timeout = 5000): Promise<T> {
    return new Promise((resolve, reject) => {
      const done = () => { clearTimeout(timer); this.waiting.delete(check) }
      const check = () => {
        const value = test()
        if (value) { done(); resolve(value) } else if (this.closed) { done(); reject(this.closed) }
      }
      const timer = setTimeout(() => { done(); reject(new Error(`Waited ${timeout} ms for ${what}`)) }, timeout)
      this.waiting.add(check)
      check()
    })
  }

  /** The items of the creative inventory. */
  get creative (): Array<{ id: number, item: Item }> {
    return this.creativeItems ??= this.creativeContent.map(entry => ({ id: entry.entry_id ?? entry.runtime_id ?? entry.stack_id, item: { ...this.items.read(entry.item)!, stackId: 0 } }))
  }

  private wake (): void { for (const check of [...this.waiting]) check() }

  get recipes (): Recipe[] {
    if (!this.craftingData) return []
    return this.knownRecipes ??= readRecipes(this.craftingData, this.items)
  }

  // Requests

  /**
   * Sends one item stack request, which `build` fills, and waits for the answer. Requests go one after the other, so
   * that each is built with the stack ids of the answer before it. The inventory changes when the server has accepted.
   */
  request (build: (draft: Draft) => void, timeout = 5000): Promise<Response> {
    const run = async (): Promise<Response> => {
      const draft = new Draft(this.lastRequest -= 2, this.inventory, this.items)
      build(draft)
      this.send('item_stack_request', this.codec.write([draft.request]))
      const response = await this.until(() => this.responses.get(draft.id), `the answer to ${draft.actions.map(a => a.type).join(', ')}`, timeout)
      this.responses.delete(draft.id)
      if (response.status !== 0) throw new RequestError(response.status, draft)
      this.inventory.commit(draft, response)
      return response
    }
    const result = this.turn.then(run)
    this.turn = result.catch(() => {})
    return result
  }

  /** Moves items between any two slots of the open screen. */
  move (from: Place, to: Place, count?: number): Promise<Response> { return this.request(draft => draft.move(from, to, count)) }
  swap (a: Place, b: Place): Promise<Response> { return this.request(draft => draft.swap(a, b)) }
  drop (from: Place, count?: number): Promise<Response> { return this.request(draft => draft.drop(from, count)) }

  /** Moves an item of the player into a slot of the open screen. */
  put (match: Match, to: Place, count?: number): Promise<Response> { return this.request(draft => draft.move(this.require(match, count), to, count)) }

  /** Moves everything in a slot to an empty slot of the player, and gives that slot. */
  async take (from: Place): Promise<Place> {
    const [to] = this.inventory.empty()
    if (!to) throw new Error('The inventory is full')
    await this.move(from, to)
    return to
  }

  /** The slot of an item that the player has. */
  require (match: Match, count = 1): Place {
    const found = this.inventory.own(match).find(({ item }) => item.count >= count)
    if (!found) throw new Error(`The player has no ${count} ${typeof match === 'string' ? match : 'such item'} in one stack`)
    return found.place
  }

  // Screens

  openInventory (): Promise<Window> {
    return this.open(() => this.send('interact', { action_id: 'open_inventory', ...this.target(this.entityId), has_position: false }), 'the inventory')
  }

  /** Clicks a block that has a screen; `face` is 0 to 5: down, up, north, south, west, east. */
  openBlock (position: Vec3, face = 1): Promise<Window> {
    return this.open(async () => {
      const clicked = this.clickBlock(position, face)
      // A click must name the block. The server answers one that does not with the right block: then it is clicked again.
      await this.until(() => this.window || this.blocks.get(blockKey(position)) !== clicked, 'an answer to the click', 1000).catch(() => {})
      if (this.window) return
      await sleep(CLICK_AGAIN)
      if (!this.window) this.clickBlock(position, face)
    }, `the block at ${blockKey(position)}`)
  }

  /** Clicks an entity: a villager, a chest minecart, or a tamed horse that the player rides. */
  openEntity (entityId: bigint): Promise<Window> {
    return this.open(() => this.clickEntity(entityId), `the entity ${entityId}`)
  }

  private async open (click: () => void | Promise<void>, what: string): Promise<Window> {
    if (this.window) await this.close()
    this.contentOf = undefined
    await click()
    const window = await this.until(() => this.window, `${what} to open`)
    if (!UI_SCREENS.has(window.type)) await this.until(() => this.contentOf === window.id, `the contents of ${what}`)
    return window
  }

  /** Closes the screen; the server gives back what is in its slots. */
  async close (): Promise<void> {
    const { window } = this
    if (!window) return
    this.send('container_close', { window_id: window.id, window_type: window.type, server: false })
    await this.until(() => this.window !== window, `${window.type} to close`)
  }

  /** Uses the item in the hand on a block, and gives the runtime id that the click has named the block by. */
  clickBlock (position: Vec3, face = 1): number {
    const block = this.blocks.get(blockKey(position)) ?? 0
    const direction = DIRECTIONS[face]
    const click = { x: 0.5 + direction.x / 2, y: 0.5 + direction.y / 2, z: 0.5 + direction.z / 2 }
    this.lookAt({ x: position.x + click.x, y: position.y + click.y, z: position.z + click.z })
    this.transaction('item_use', {
      action_type: 'click_block',
      trigger_type: 'player_input',
      block_position: position,
      face,
      click_pos: click,
      block_runtime_id: block,
      client_prediction: 'success',
      client_cooldown_state: 'off'
    })
    const { interactAction: action } = this.version
    if (action) this.send('player_action', { runtime_entity_id: this.runtimeId(this.entityId), action, position, face })
    return block
  }

  clickEntity (entityId: bigint): void {
    const target = this.entities.get(entityId)
    if (target) this.lookAt(target.position)
    this.send('interact', { action_id: 'mouse_over_entity', ...this.target(entityId), has_position: true, position: { x: 0, y: 0, z: 0 } })
    this.transaction('item_use_on_entity', { entity_runtime_id: this.runtimeId(entityId), action_type: 'interact', click_pos: { x: 0, y: 0, z: 0 } })
  }

  /** Uses the item in the hand in the air: it wears armor, for example. */
  useItem (): void {
    this.transaction('item_use', {
      action_type: 'click_air',
      trigger_type: 'player_input',
      block_position: { x: 0, y: 0, z: 0 },
      face: 255,
      click_pos: { x: 0, y: 0, z: 0 },
      block_runtime_id: 0,
      client_prediction: 'success',
      client_cooldown_state: 'off'
    })
  }

  private transaction (type: string, data: any): void {
    const { transactionForm: form } = this.version
    this.send('inventory_transaction', {
      transaction: {
        ...(form === 'flat' ? { legacy_request_id: 0, network_ids: false, inventory_actions: [] } : { legacy: { legacy_request_id: 0 }, actions: form === 'nested' ? { network_ids: false, actions: [] } : [] }),
        transaction_type: type,
        transaction_data: { hotbar_slot: this.selected, held_item: this.items.write(this.held), hand: 'main_hand', player_pos: this.position, ...data }
      }
    })
  }

  get held (): Item | undefined { return this.inventory.at(own(this.selected)) }

  /** Takes a hotbar slot into the hand. */
  select (slot: number): void {
    this.selected = slot
    this.send('mob_equipment', { runtime_entity_id: this.runtimeId(this.entityId), item: this.items.write(this.held), slot, selected_slot: slot, window_id: 'inventory', windows_id: 'inventory' })
  }

  private runtimeId (id: bigint): bigint | number { return this.version.transactionForm === 'flat' ? Number(id) : id }
  private target (id: bigint) { return { target_entity_id: id, target_runtime_entity_id: Number(id) } }

  lookAt ({ x, y, z }: Vec3): void {
    const { position: eyes } = this
    const across = Math.hypot(x - eyes.x, z - eyes.z)
    this.rotation = { pitch: -Math.atan2(y - eyes.y, across) * 180 / Math.PI, yaw: across ? -Math.atan2(x - eyes.x, z - eyes.z) * 180 / Math.PI : 0 }
    this.sendInput()
  }

  private sendInput (): void {
    const { pitch, yaw } = this.rotation
    const pressed = ['block_breaking_delay_enabled', 'vertical_collision', ...(this.teleported ? ['handled_teleport'] : [])]
    this.teleported = false
    const none = { x: 0, z: 0 }
    try {
      this.send('player_auth_input', {
        pitch,
        yaw,
        head_yaw: yaw,
        position: this.position,
        move_vector: none,
        input_data: this.version.inputForm === 'list' ? pressed : { item_interact: false, item_stack_request: false, block_action: false, client_predicted_vehicle: false, ...Object.fromEntries(pressed.map(name => [name, true])) },
        input_mode: 'mouse',
        play_mode: 'screen',
        interaction_model: 'crosshair',
        interact_rotation: { x: pitch, z: yaw },
        tick: this.tick++,
        delta: { x: 0, y: 0, z: 0 },
        transaction_presence: false,
        item_stack_request_presence: false,
        block_action_presence: false,
        vehicle_rotation_presence: false,
        predicted_vehicle_presence: false,
        analogue_move_vector: none,
        raw_move_vector: none,
        camera_orientation: { x: -Math.sin(yaw * Math.PI / 180) * Math.cos(pitch * Math.PI / 180), y: -Math.sin(pitch * Math.PI / 180), z: Math.cos(yaw * Math.PI / 180) * Math.cos(pitch * Math.PI / 180) }
      })
    } catch (error) {
      if (!this.closed) throw error
    }
  }

  // Packets

  private receive (name: string, params: any): void {
    this.handle(name, params)
    this.wake()
  }

  private handle (name: string, p: any): void {
    switch (name) {
      case 'start_game':
        this.entityId = BigInt(p.runtime_entity_id)
        this.gameMode = p.player_gamemode
        if (p.player_position) this.position = p.player_position
        if (p.itemstates) this.items.register(p.itemstates)
        break
      case 'item_registry': this.items.register(p.itemstates); break
      case 'crafting_data': this.craftingData = p; this.knownRecipes = undefined; break
      case 'creative_content': this.creativeContent = p.items; this.creativeItems = undefined; break
      case 'set_player_game_type': this.gameMode = p.gamemode; break
      case 'move_player':
        if (BigInt(p.runtime_id) !== this.entityId) break
        this.position = p.position
        this.teleported = true
        break
      case 'correct_player_move_prediction': this.position = p.position; break
      case 'update_block': this.blocks.set(blockKey(p.position ?? p.coordinates), p.block_runtime_id); break
      case 'add_entity':
        this.entities.set(BigInt(p.runtime_id ?? p.runtime_entity_id), { type: p.entity_type, uniqueId: BigInt(p.unique_id ?? p.entity_id_self), position: p.position ?? { x: p.x, y: p.y, z: p.z } })
        break
      case 'remove_entity':
        for (const [id, entity] of this.entities) if (entity.uniqueId === BigInt(p.entity_id_self)) this.entities.delete(id)
        break
      case 'inventory_content': {
        const window = p.window_id ?? p.inventory_id
        const area = AREAS[window] ?? (window === this.window?.id ? 'open' : undefined)
        if (area) this.inventory.setAll(area, p.input.map((item: any) => this.items.read(item)))
        this.contentOf = window
        break
      }
      case 'inventory_slot': {
        const area = AREAS[p.window_id] ?? (p.window_id === this.window?.id ? 'open' : undefined)
        if (area) this.inventory.setSlot(area, p.slot, this.items.read(p.item))
        break
      }
      case 'inventory_transaction': { // what the player picks up comes so
        const { transaction: t } = p
        for (const action of t.inventory_actions ?? t.actions?.actions ?? t.actions ?? []) {
          const area = AREAS[action.inventory_id ?? action.window_id]
          if (action.source_type !== 'container' || !area) continue
          const item = this.items.read(action.new_item)
          if (item && action.new_item_stack_id) item.stackId = action.new_item_stack_id
          if (!item || item.stackId) this.inventory.setSlot(area, action.slot, item)
        }
        break
      }
      case 'item_stack_response':
        for (const response of this.codec.readResponses(p)) this.responses.set(response.id, response)
        break
      case 'container_open':
        this.window = { id: p.window_id, type: p.window_type === 255 ? 'inventory' : p.window_type, position: p.coordinates, data: {}, ...(p.runtime_entity_id > 0n && { entityId: p.runtime_entity_id }) }
        break
      case 'update_trade':
        this.window = { id: p.window_id, type: p.window_type, entityId: p.villager_unique_id, data: {} }
        this.offers = p.offers.value.Recipes?.value.value ?? []
        break
      case 'update_equipment': // a horse
        this.window = { id: p.window_id, type: p.window_type, entityId: p.entity_id, data: {} }
        break
      case 'container_set_data':
        if (this.window && p.window_id === this.window.id) this.window.data[p.property] = p.value
        break
      case 'container_close':
        this.window = undefined
        this.enchantOptions = []
        this.inventory.clear('open')
        break
      case 'player_enchant_options': this.enchantOptions = p.options ?? p.enchant_options; break
    }
  }
}

/** The block's position under the player's feet. */
export const feet = ({ x, y, z }: Vec3): Vec3 => ({ x: Math.floor(x), y: Math.floor(y - EYES + 0.01), z: Math.floor(z) })
