// Plays a whole session through one Client: what the server sent, in its order, and what the user did. The client says the rest itself, and
// each of its packets has to be the vanilla client's: the same bytes, on the same tick, in the same order. Nothing is put right between
// the cases.
import { statSync } from 'node:fs'
import prismarineRegistry from 'prismarine-registry'
import { feet } from '../../../src/client/systems/sounds.ts'
import { ManualClock } from '../../../src/client/clock.ts'
import { Client } from '../../../src/client/client.ts'
import type { FormCancelReason } from '../../../src/protocol/codecs/modal_form_response.ts'
import { npcButton } from '../../../src/protocol/codecs/npc_request.ts'
import type { ModalValue } from '../../../src/client/form-handles.ts'
import type { FormHandle } from '../../../src/client/forms.ts'
import { BedrockPhysicsEngine } from '../../../src/physics/bedrock.ts'
import { openInventory, openMount } from '../../../src/protocol/codecs/interact.ts'
import type { BlockFace, HotbarSlot } from '../../../src/protocol/enums.ts'
import type { Item } from '../../../src/protocol/items.ts'
import type { PacketsIn, Vec3 } from '../../../src/protocol/packets.ts'
import { readResponses, type Response } from '../../../src/protocol/requests.ts'
import { enumOf, findField, schemaOf } from '../../../src/protocol/schema.ts'
import { Wire, type AnyPacket, type PacketIn, type PacketOut } from '../../../src/protocol/wire.ts'
import { blobsIn } from '../../../src/state/columns.ts'
import { applyPacket, slotKey, type ClientState } from '../../../src/state/index.ts'
import { directionTo } from '../../../src/client/crosshair.ts'
import { add, subtract } from '../../../src/client/look.ts'
import { asks, hashOf, type WorldState } from '../../../src/state/world.ts'
import { FakeConnection } from '../../../test/support/fake-connection.ts'
import { entries, recording, versionOf, type Logged } from '../../../test/support/recording.ts'
import { detailOf, digsByFrame, IGNORED, inputDifferences, onlyDigs, packetDifferences, type Digs, type Sent, type Tick } from './compare.ts'
import { OF_STEPS, Steps, WITHOUT_KEYS, type CraftLog, type Part } from './steps.ts'
import { look, press } from './input.ts'
import { bigWaves, type BoatTick, type Ride } from './waves.ts'
import { readBlob, type Session } from './paths.ts'

interface StackRequest { actions?: ReadonlyArray<{ destination?: { slot: number } }> }

export interface CaseResult {
  name: string
  inputs: number
/** The first input that is not the vanilla client's. `at` counts from 1 in the case. */
  input?: { at: number, tick: string, differs: string[], detail: string }
  /** How many inputs differ. */
  differ: number
  /** How many are only near, as the recording does not say the time to the millisecond, and the way of what the player rides goes by it, and digging by the frames. */
  near: number
  packets: string[]
  /** What the client could not handle. */
  problems: string[]
  /** Blocks around the player are not in the recording, nor in any blob that is known: nothing can be said of the client. */
  noWorld: boolean
}

export interface SessionResult extends Session {
  version?: string
  /** When it was recorded. */
  time: number
  cases: CaseResult[]
  /** The packets that minecraft-data can not read, and how many. */
  unread: Record<string, number>
  /** The steps on screens that can not be played yet, and how many. */
  unplayed?: Record<string, number>
  missingBlobs: number
  /** Why it was not played. */
  skipped?: string
  /** What broke the replay. */
  error?: string
}

type Read = Logged | { time: number, serverbound: boolean, packet: AnyPacket, bytes: Buffer, /** read within the next tick, after what the user does in it */ within?: boolean, /** until this tick a request still calls the stacks by the ids of the requests that it answers */ unread?: number }

function blobHashes ({ name, params }: AnyPacket): string[] {
  if (name === 'level_chunk') return params.cache_enabled ? blobsIn(params).map(String) : []
  if (name !== 'subchunk' || !params.cache_enabled) return []
  const { entries: sections = [params] } = params as { entries?: Array<{ blob_id?: Parameters<typeof hashOf>[0] }>, blob_id?: Parameters<typeof hashOf>[0] }
  return sections.flatMap(({ blob_id: id }) => id === undefined ? [] : [String(hashOf(id))])
}

function read (file: string, version: string, unread: Record<string, number>, wire: Wire): Read[] {
  const found: Read[] = [], names = enumOf(findField(schemaOf(version).types['mcpe_packet'], 'name'))
  for (const entry of entries(file)) {
    if ('log' in entry) { found.push(entry); continue }
    try {
      const packet = wire.read(entry.bytes)
      if (packet.name === 'start_game' || packet.name === 'item_registry') {
        const shield = (packet.params as { itemstates?: Array<{ name: string, runtime_id: number }> }).itemstates?.find(({ name }) => name === 'minecraft:shield')
        if (shield) wire.setShieldId(shield.runtime_id)
      }
      found.push({ time: entry.time, serverbound: entry.serverbound, packet, bytes: entry.bytes })
    } catch {
      const what = names[entry.id] ?? `id ${entry.id}`
      unread[what] = (unread[what] ?? 0) + 1
    }
  }
  return found
}

const AT_ONCE: ReadonlySet<string> = new Set(['command_request', 'block_pick_request', 'entity_pick_request'])
type Asks = Array<{ request_id: number }>
const requestsOf = (entry: Read): Asks => 'packet' in entry && entry.packet.name === 'item_stack_request' ? (entry.packet.params as { requests: Asks }).requests : []
const answersOf = (entry: Read): Asks => 'packet' in entry && entry.packet.name === 'item_stack_response' ? (entry.packet.params as { responses: Asks }).responses : []

const isInput = (entry: Read): boolean => 'packet' in entry && entry.packet.name === 'player_auth_input'

/** The entity that the player says it leaves, and the one that the server moves. */
function leftBy (entry: Read): string | undefined {
  if (!('packet' in entry) || entry.packet.name !== 'interact') return undefined
  const { action_id: action, target_entity_id: id } = entry.packet.params as { action_id?: string, target_entity_id?: bigint }
  return action === 'leave_vehicle' ? String(id) : undefined
}
const movedBy = (entry: Read): string | undefined => 'packet' in entry && /^move_entity(_delta)?$/.test(entry.packet.name) ? String((entry.packet.params as { runtime_entity_id?: bigint }).runtime_entity_id) : undefined

/**
 * This client asks with the next input what the vanilla client has asked for before it. So the answer to a request of the same tick
 * comes within that input, as does what it says of the slots after an edit of a book. One whose request the next one still calls a stack by is read
 * for the hand, but not yet for the screen.
 * From 1.26.60 a move of what the player has just left comes within the input too: it got off where that went before. Until then a move goes
 * there a few ticks later only. But a boat takes none until then, and a happy ghast is not left before the server says so.
 */
function inTheOrderRead (all: Read[], movesAtOnce: boolean): Read[] {
  const read: Read[] = [], others = new Set<string>()
  let asked = new Set<number>(), edits = false, left: string | undefined, late: ((entry: Read) => void) | undefined
  const inputAfter = (from: number) => { const at = all.findIndex((entry, i) => i > from && isInput(entry)); return at < 0 ? all.length : at }
  const tickOf = (from: number) => all.findLastIndex((entry, i) => i < from && isInput(entry)) + 1
  /** The next request, or one of the same tick, when it comes within two ticks and calls a stack by one of these ids. */
  const askedUnread = (from: number, ids: number[]): number | undefined => {
    for (let at = tickOf(from), inputs = 0; at < all.length && inputs < 3; at++) {
      const asks = requestsOf(all[at]!)
      if (isInput(all[at]!)) inputs++
      if (!asks.length) continue
      const own = new Set(asks.map(ask => ask.request_id)), said = JSON.stringify(asks, (_, value: unknown) => typeof value === 'bigint' ? String(value) : value)
      return ids.some(id => !own.has(id) && new RegExp(`"stack_id":${id}\\b`).test(said)) ? at : undefined
    }
    return undefined
  }
  for (const [i, entry] of all.entries()) {
    for (const { request_id: id } of requestsOf(entry)) asked.add(id)
    const ids = answersOf(entry).map(({ request_id: id }) => id), asks = ids.length ? askedUnread(i, ids) : undefined
    if ('packet' in entry && entry.packet.name === 'add_entity' && /boat$|happy_ghast$/.test(String(entry.packet.params['entity_type']))) others.add(String(entry.packet.params['runtime_entity_id'] ?? entry.packet.params['runtime_id']))
    left = leftBy(entry) ?? left
    edits ||= 'packet' in entry && entry.serverbound && entry.packet.name === 'book_edit'
    // and what it says of them until then
    if (late && 'packet' in entry && entry.packet.name === 'inventory_slot') late(entry)
    else if (edits && 'packet' in entry && !entry.serverbound && /^(inventory_(content|slot|transaction)|player_hotbar)$/.test(entry.packet.name)) read.push({ ...entry, within: true })
    else if (movesAtOnce && left !== undefined && !others.has(left) && movedBy(entry) === left) read.push({ ...entry, within: true })
    else if (asks !== undefined) {
      const input = all[inputAfter(asks)]
      read.push({ ...entry, unread: input && 'packet' in input ? Number((input.packet.params as { tick?: bigint }).tick) : Infinity })
    } else if (!ids.some(id => asked.has(id))) read.push(entry)
    else {
      // what the server says of the slots comes with its answer
      const answer = [...read.splice(read.findLastIndex(before => !('packet' in before && before.packet.name === 'inventory_slot')) + 1), entry]
      late = one => { read.push({ ...one, within: true }) }
      answer.forEach(late)
    }
    if (isInput(entry)) {
      asked = new Set()
      edits = false
      left = undefined
      late = undefined
    }
  }
  return read
}

/** Whether a section next to the player waits for a blob. A column whose sections the client asks for waits only for its biomes. */
function lacksBlocks ({ waiting }: WorldState, { x, y, z }: Vec3): boolean {
  const near = (a: number, b: number) => Math.abs(a - Math.floor(b / 16)) <= 1
  return waiting.some(at => at.kind === 'column' ? !asks(at.packet) && near(at.packet.x, x) && near(at.packet.z, z) : near(at.x, x) && near(at.y, y) && near(at.z, z))
}

interface Change { source_type?: string, new_item?: { network_id?: number } }
interface Use { action_type?: string, trigger_type?: string, client_prediction?: string, entity_runtime_id?: bigint | number, block_position?: Vec3, face?: BlockFace, click_pos?: Vec3 }
interface Sayings {
  name?: string
  path?: string
  form_id?: number
  request_type?: string
  message?: string
  cause?: string
  cancel_reason?: FormCancelReason
  transaction?: {
    transaction_type?: string
    transaction_data?: Use
    legacy_request_id?: number
    legacy?: { legacy_request_id?: number }
    actions?: Change[] | { actions: Change[] }
    inventory_actions?: Change[]
  }
  action?: string
  action_id?: string
  selected_slot?: HotbarSlot
  window_id?: string
  windows_id?: string
  command?: string
  data?: string
}

function changesIn ({ actions = [], inventory_actions: flat }: NonNullable<Sayings['transaction']>): Change[] {
  return flat ?? (Array.isArray(actions) ? actions : actions.actions)
}

/** What the user did when the client says this, played by the methods that a user of this client has. */
function deedOf (client: Client, name: string, params: object): (() => void) | undefined {
  const { internals: { interaction }, commands, forms } = client, { transaction, command, data, action, action_id: actionId, selected_slot: slot, window_id: named, windows_id: windowId = named, message, cause, cancel_reason: reason, form_id: form, name: store, path, request_type: request } = params as Sayings
  if (name === 'command_request' && command) return () => { commands.run(command).catch(() => {}) }
  if (name === 'respawn') return () => { if (client.state.player.dead === 'dead') client.player.respawn() }
  if (name === 'interact' && actionId === 'open_inventory') return () => { const { player: { riding } } = client.state; client.send('interact', riding ? openMount(riding.entityId) : openInventory(client.state)) }
  if (name === 'modal_form_response') return () => { if (forms.current?.id === form) answer(forms.current, data, reason) }
  if (name === 'npc_request' && request === 'execute_closing_commands') return () => { forms.npc?.close() }
  // which button it was says only the packet
  if (name === 'npc_request' && request === 'execute_action') return () => { forms.npc?.select(npcButton(params as { action_type: string | number })) }
  if (name === 'serverbound_data_store') return () => { forms.press(/([^.]+)\.onClick$/.exec(path ?? store ?? '')?.[1] ?? '') }
  if (name === 'filter_text_packet') return () => { client.pointer.type(String((params as { text: string }).text)) }
  if (name === 'text' && message) return () => { client.chat.say(message) }
  if (name === 'server_settings_request') return () => { forms.openSettings() }
  if (name === 'block_pick_request' || name === 'entity_pick_request') return () => { interaction.pick() }
  if (name === 'show_credits') return () => { client.player.leaveCredits() }
  if (name === 'virtual_container_close' && cause === 'user_closed') return () => { client.internals.screens.closeVirtual() }
  if (name === 'player_action' && action === 'stop_sleeping') return () => { if (client.state.player.bed) interaction.wake() }
  if (name === 'player_action' && action === 'stop_item_use_on') return () => { interaction.release() }
  if (name === 'mob_equipment' && windowId === 'inventory' && slot !== undefined) return slot === client.state.player.selected ? undefined : () => { interaction.select(slot) }
  if (!transaction) return undefined
  const { transaction_type: type, transaction_data: use } = transaction
  if (type === 'item_release') return () => { interaction.releaseItem() }
  if (type === 'item_use' && use?.action_type === 'click_air') return () => { interaction.useItem({ held: true }) }
  // the key that stays down clicks again by itself: how often depends on the frames, and each click takes an id
  if (type === 'item_use' && use?.trigger_type === 'simulation_tick') return () => {}
  if (type === 'item_use' && use?.action_type === 'click_block' && use.client_prediction !== 'failure') return () => { interaction.clickBlock(use.block_position!, use.face, { held: true }) }
  if (type === 'item_use_on_entity' && use?.action_type === 'attack') return () => { interaction.attack(BigInt(use.entity_runtime_id!)) }
  if (type === 'item_use_on_entity' && use?.action_type === 'interact') return () => { interaction.clickEntity(BigInt(use.entity_runtime_id!)) }
  const changes = changesIn(transaction)
  if (type !== 'normal' || !changes.some(({ source_type: source }) => source === 'world_interaction')) return undefined
  const left = changes.find(({ source_type: source }) => source === 'container')?.new_item?.network_id
  return () => { interaction.drop(!left) }
}

function answer (form: FormHandle | undefined, data: string | undefined, reason?: FormCancelReason): void {
  const said = data === undefined ? null : JSON.parse(data) as unknown
  if (said === null) form?.cancel(reason)
  else if (form?.kind === 'action') form.select(Number(said))
  else if (form?.kind === 'message') form.choose(said ? 1 : 2)
  else form?.submit(said as ModalValue[])
}

/** Who is dead sends no input: one that comes after the death was on its way when the vanilla client read of it. */
function deathsAsRead (all: Read[]): Read[] {
  const read = [...all], start = all.flatMap(entry => 'packet' in entry && entry.packet.name === 'start_game' ? [entry.packet.params.runtime_entity_id] : [])[0]
  const is = (entry: Read, name: string, serverbound: boolean) => 'packet' in entry && entry.serverbound === serverbound && entry.packet.name === name
  for (const entry of all) {
    if (!is(entry, 'entity_event', false) || !('packet' in entry)) continue
    const { event_id: event, runtime_entity_id: id } = entry.packet.params as { event_id?: string, runtime_entity_id?: bigint }
    if (event !== 'death_animation' || String(id) !== String(start)) continue
    const at = read.indexOf(entry), asks = read.findIndex((other, i) => i > at && is(other, 'respawn', true)), last = read.findLastIndex((other, i) => i < asks && isInput(other))
    if (last > at) read.splice(last, 0, ...read.splice(at, 1))
  }
  return read
}

/** From when the client takes a packet until the observer writes it, in nanoseconds. */
const READING = 2_000_000
const isSame = (a: Vec3, b: Vec3): boolean => a.x === b.x && a.y === b.y && a.z === b.z

/** No recording of the old versions has the frames: one is where the rider is on the way between two ticks, `from` 0 to 1. The other axes and the turn have to agree with it. */
function frameOf (seat: (at: number) => Vec3, place: Vec3, since = 0): number | undefined {
  const [from, to] = [seat(0), seat(1)], axis = (['x', 'y', 'z'] as const).reduce((a, b) => Math.abs(to[b] - from[b]) > Math.abs(to[a] - from[a]) ? b : a), way = to[axis] - from[axis]
  if (Math.abs(way) < 1e-5) return undefined
  let at = (place[axis] - from[axis]) / way
  for (let i = 0; i < 3; i++) at += (place[axis] - seat(at)[axis]) / way
  if (at < since - 0.02 || at > 1.02) return undefined
  if (at < -0.02) return at
  // the clock of most of them has whole milliseconds
  const whole = Math.round(at * 50) / 50
  return seat(whole)[axis] === place[axis] ? whole : Math.min(1, Math.max(0, at))
}

/** Where the eyes were in the frame that a click was made in, on their way in the last tick: the crosshair met the block there. */
function eyesAt ({ input: { camera }, player: { past, tick, position: to } }: ClientState, { block_position: block, click_pos: at }: Use): Vec3 | undefined {
  const from = past.get(tick - 2n)?.position, look = directionTo(camera), up = (['x', 'y', 'z'] as const).reduce((a, b) => Math.abs(look[b]) > Math.abs(look[a]) ? b : a)
  if (!from || !block || !at || isSame(from, to)) return undefined
  const met = add(block, at), meets = (eyes: Vec3) => { const far = (met[up] - eyes[up]) / look[up]; return { x: eyes.x + look.x * far, y: eyes.y + look.y * far, z: eyes.z + look.z * far } }
  const start = meets(from), way = subtract(meets(to), start), gone = subtract(met, start), length = way.x ** 2 + way.y ** 2 + way.z ** 2
  const part = (gone.x * way.x + gone.y * way.y + gone.z * way.z) / length
  if (!(part > -0.02 && part < 1.02)) return undefined
  const eyes = { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part, z: from.z + (to.z - from.z) * part }
  return isNear(meets(eyes), met, 0.02) ? eyes : undefined
}

/** The frames come 64 times in a second, which is 16 in five ticks. */
const ROUND = 5, FRAME = 5 / 16
/** How far a boat is from where it was, at most, while the recording says where it is. */
const WAVE = 0.001
/** Less than what moves goes in a tick. */
const NEAR = 0.1
/** What the place of a boat, a little off by the time, changes its speed by, at most. */
const SLOW = 0.0005
const isNear = (a: object, b: object, by = NEAR): boolean => Object.entries(b).every(([key, value]) => Math.abs((a as Record<string, number>)[key]! - value) <= by)

/** What says where a rider gets off and where its vehicle is. */
const SEATED: ReadonlySet<string> = new Set(['leave_vehicle', 'move_entity'])
/** What says where it is after that: before 1.19.10 who gets off does so where the first frame of the tick drew the vehicle. */
const AFTER: ReadonlySet<string> = new Set(['move_player', 'Land', 'Splash'])
/** How far the eyes of who steers a boat are over it. */
const SEAT = 1.02001
/** What a boat that comes to rest goes in a tick, at most. */
const SLIP = 0.005
const kindOf = ({ name, params }: { name: string, params: unknown }): string => { const { action_id: action, sound_id: sound } = params as Sayings & { sound_id?: string }; return action ?? sound ?? name }

/** An input with the places and the turn of another one that are near its own. */
function nearly (input: PacketOut, other: Record<string, unknown>, by = NEAR): PacketOut {
  const params = input.params as unknown as Record<string, unknown>
  const taken = ['position', 'delta', 'vehicle_rotation'].filter(key => params[key] && other[key] && isNear(params[key], other[key], key === 'delta' ? SLOW : by)).map(key => [key, other[key]])
  return { ...input, params: { ...params, ...Object.fromEntries(taken) } } as unknown as PacketOut
}

/** Chance makes some waves under a boat big ones. Until 1.26.10 a recording does not say which: the heights of the boat do. */
export function replay (session: Session, onTicks?: (rows: TickRow[]) => void): SessionResult {
  const { rides, frames, rows, ...plain } = play(session, new Set())
  if (!rides.length && !frames.size) {
    onTicks?.(rows)
    return plain
  }
  const solved = rides.map(bigWaves)
  const { rides: _, frames: __, rows: last, ...result } = play(session, new Set(solved.flatMap(({ big }) => big)), frames)
  onTicks?.(last)
  return result
}

/** An input of the vanilla client, and ours of the same tick. */
export interface TickRow { tick: number, case: string, vanilla: Record<string, unknown>, ours: Record<string, unknown>, differs: string[], /** The body of our physics. No packet says it of the vanilla client: see its flag `vertical_collision`. */ onGround: boolean }

/** What a play finds out for the next one: the ways of the boats, and where the frames were in the ticks. */
interface Found { rides: Ride[], frames: Map<number, number>, rows: TickRow[] }

function play (session: Session, waves: ReadonlySet<number>, frames?: ReadonlyMap<number, number>): SessionResult & Found {
  const { file } = session, unread: Record<string, number> = {}, unplayed: Record<string, number> = {}
  const result: SessionResult & Found = { ...session, rides: [], frames: new Map(), rows: [], time: statSync(file).mtimeMs, cases: [], unread, unplayed, missingBlobs: 0 }
  const first = recording(file).find(({ serverbound }) => serverbound)?.id
  const version = first === 1 || first === 193 ? versionOf(file) : undefined
  if (!version) return { ...result, skipped: 'it has no login' }
  result.version = version

  const wire = new Wire(version), plays = prismarineRegistry(`bedrock_${version}`).version, all = deathsAsRead(inTheOrderRead(read(file, version, unread, wire), plays['>=']('1.26.60') || plays['<']('1.16.210')))
  const connection = new FakeConnection(), physics = new BedrockPhysicsEngine(), loaded = { world: false, screen: false }
  // how long the client loads is not in what the server says
  /** When the vanilla client made its last input, in ns. */
  let ticked = 0
  const client = new Client(connection, version, { clock: new ManualClock(), time: () => ticked / 1e6, physics, loading: { world: () => loaded.world, screen: () => loaded.screen } })
  const { player, world } = client.state
  // the first one is sent before a server could have said anything of it
  const aims = all.find(entry => 'packet' in entry && entry.packet.name === 'client_camera_aim_assist')
  if (aims && 'packet' in aims) client.state.input.aimAssist = (aims.packet.params as { allow_aim_assist: boolean }).allow_aim_assist
  for (const hash of new Set(all.flatMap(entry => 'packet' in entry && !entry.serverbound ? blobHashes(entry.packet) : []))) {
    const blob = readBlob(hash, version)
    if (blob) world.blobs.set(hash, blob)
  }

  const asked = new Set<number>(), answered = new Set<number>(), missing = new Set<string>()
  /** What is sent up to the next input. A case that ends before it still has it. */
  let tick: Tick = { tick: 0n, vanilla: [], ours: [] }
  let open: CaseResult | undefined, last: CaseResult | undefined, spawned = false, started = false, lastTick = 0n
  const ticks = new Map<CaseResult, Tick[]>()
  /** What we sent right after the last input of a case. */
  const after = new Map<CaseResult, Pick<Tick, 'tick' | 'ours'>>()
  /** The inputs that differ only in what they say of blocks: what comes of them is seen at the end of the case. */
  const digs = new Map<CaseResult, { said: Digs[], input: NonNullable<CaseResult['input']>, noWorld: boolean }>()
  const bytesOf = (packet: PacketOut): Sent => {
    try {
      const bytes = wire.write(packet)
      return { name: packet.name, params: wire.read(bytes).params, bytes }
    } catch (error) { return { ...packet, bytes: Buffer.from(`can not be written: ${(error as Error).message}`) } }
  }

  /** What is left to do of the last step on a screen: each part waits for the moment in which the vanilla client did it. */
  let parts: Part[] = [], details: CraftLog = {}
  /** The id of the first request that the vanilla client has sent since the last input. */
  let request: number | undefined, legacy: number | undefined
  /** The vanilla client has closed a screen since the last input, and what the server has said to it. */
  let closing = false, placed = false, using = false, useIsDown = false, closed: object | undefined
  const within: PacketIn[] = []
  const steps = new Steps(client, !WITHOUT_KEYS.test(file)), did = (does: () => void): void => {
    const stop = client.input.onTick(() => {
      stop()
      // one step that differs does not make all requests after it differ
      if (request !== undefined) client.state.requests.last = request + 2
      if (legacy !== undefined) client.state.requests.lastLegacy = legacy + 2
      request = legacy = undefined
      try { does() } catch (error) { client.problems.push(error as Error) }
    })
  }
  /** The answers that the vanilla client had read for the hand, but until a tick not for the screen, and the slots that their requests had emptied. */
  let unreadYet: Array<{ until: number, answers: Response[], emptied: Array<[string, number]> }> = []
  const called: Array<[key: string, as: Item, known: Item]> = []
  // before all that the user does in the tick: until it is over the stacks keep the ids of these requests
  client.input.onTick(() => {
    const { inventory } = client.state
    for (const { answers, emptied } of unreadYet) {
      for (const { id, slots } of answers) {
        for (const slot of slots) {
          const key = slotKey(slot), item = inventory.slots.get(key)
          if (item && item.stackId === slot.stackId) called.push([key, { ...item, stackId: id }, item])
        }
      }
      for (const [key, by] of emptied) if (!inventory.slots.get(key)) inventory.emptied.set(key, by)
    }
    inventory.apply(called.map(([key, as]) => [key, as]))
  })
  const readUntil = (tick: number): void => {
    const { inventory } = client.state
    inventory.apply(called.splice(0).filter(([key, as]) => inventory.slots.get(key) === as).map(([key, , known]) => [key, known]))
    for (const { emptied } of unreadYet) for (const [key, by] of emptied) if (inventory.emptied.get(key) === by) inventory.emptied.delete(key)
    unreadYet = unreadYet.filter(({ until }) => until > tick)
  }
  /** Who is dead has no input that says when: a tick for each thing that the vanilla client does. */
  let dead = false, rested = false, transferred = false
  const others = (packets: PacketOut[]) => packets.filter(packet => !IGNORED.has(packet.name)).map(bytesOf)
  const DEAD: ReadonlySet<unknown> = new Set(['respawn', 'dimension_change_ack', 'serverbound_loading_screen'])
  const rest = (does?: () => void): void => {
    rested = true
    connection.sent.length = 0
    client.step()
    does?.()
    tick.ours.push(...connection.sent.map(packet => packet as PacketOut).filter(({ name }) => !IGNORED.has(name)).map(bytesOf))
  }
  const before: Array<() => void> = [], unanswered: number[] = []
  /** What the vanilla client has not asked for, or has long had an answer to, has none, and does not go on into the next case. */
  const refuse = (): void => { if (unanswered.length) connection.receive('item_stack_response', { responses: unanswered.splice(0).map(id => ({ status: 'error', request_id: id })) }) }
  const playPart = (name: string, requests: readonly StackRequest[] = []): void => {
    // closing gives back only what there is
    const at = parts.findIndex(({ by }) => by ? by === name : name !== 'drag stop')
    if (at < 0) return
    const [part] = parts.splice(0, at + 1).slice(-1)
    // the button goes up before anything else that the tick does
    if (part && name === 'drag stop') before.push(part.does)
    else if (part) {
      // a fast drag is over more than one slot in a frame
      const filled = new Set(requests.flatMap(({ actions = [] }) => actions.map(({ destination }) => destination?.slot))), frame = [part]
      while (parts[0]?.over && filled.has(parts[0].over())) frame.push(parts.shift()!)
      did(frame.length > 1 ? () => { client.stacks.together(() => { for (const { does } of frame) does() }) } : part.does)
    }
  }

  /** Until 1.21.20 a click does not say what has made it. The first one of a key that goes down is the user's, the others the held key's. */
  let pressing: 'down' | 'clicked' | undefined
  /** Older recordings do not have the attack key: what it hits is done from the packet. */
  const saysWaves = all.some(entry => 'log' in entry && entry.log['type'] === 'big-wave-roll')
  const came = new WeakMap<object, number>(), guessesTime = client.state.globals.registry.version['<']('1.26.60') && !all.some(entry => 'log' in entry && entry.log['type'] === 'tick-clock')
  /** The click since the last input that has placed something, or else the first one. */
  let clicked: { use: Use, places: boolean } | undefined
  let place: Vec3 | undefined, rode = false, ride: Ride | undefined
  if (guessesTime) {
    // the random seed says the tick clock too, but not where the frames were
    if (!all.some(entry => 'log' in entry && 'tickClockNs' in entry.log)) physics.time = packet => packet ? came.get(packet) : ticked
    physics.startsAt = shown => {
      if (!place || isNear(shown, place)) return place
      // before 1.20.60 it is the rider that is told, in its seat
      const y = Math.fround(place.y - SEAT)
      return Math.abs(shown.y - y) < WAVE && Math.abs(shown.y - y) > WAVE / 40 ? { ...shown, y } : undefined
    }
  }
  /** Where the rider went in the tick of the last frame and in the ones after it. */
  let undrawn: Array<{ tick: number, seat: (at: number) => Vec3 }> = []
  physics.drawnAt = seat => {
    const tick = Number(client.state.player.tick), sits = place && { ...place, y: feet(place.y) }
    if (undrawn.at(-1)?.tick !== tick - 1) undrawn = []
    undrawn.push({ tick, seat })
    // no frame has come since then when it is still on the way of a tick before
    const last = sits ? undrawn.findLastIndex(({ seat }) => frameOf(seat, sits) !== undefined || isSame(seat(1), sits)) : -1
    if (last > 0) undrawn = undrawn.slice(last)
    const at = last < 0 ? undefined : frameOf(seat, sits!, -Infinity)
    if (at === undefined || !/boat/.test(client.state.entities.get(client.state.player.riding?.entityId ?? -1n)?.type ?? '')) return at
    const [from, to] = [seat(0), seat(1)]
    if (Math.hypot(to.x - from.x, to.z - from.z) > SLOW) {
      result.frames.set(tick, at)
      return at
    }
    // the height is what the waves change: a frame has the time of the ones that come a whole number of rounds after it
    const later = [1, 2, 3, 4, 5].map(rounds => frames?.get(tick + rounds * ROUND)).filter(one => one !== undefined)
    if (later.length < 2 || Math.abs(later[0]! - later[1]!) > 0.05) return at
    // the last frame before a tick, or the first one after it: then the last one is a frame earlier or later
    const frame = later[0]!, other = frame > 0.95 ? frame - FRAME : frame < 0.05 ? frame + FRAME : frame
    return Math.abs(other - at) < Math.abs(frame - at) ? other : frame
  }
  const [hasAttackKey, hasUseKey] = ['attack', 'use'].map(key => all.some(entry => 'log' in entry && entry.log['key'] === key))
  /** Two steps of a case that only say "attack", or "use", are the key that goes down and up, a single one is a hit. */
  const comesUp = (from: number, key: 'attack' | 'use'): boolean => {
    for (const entry of all.slice(from + 1)) {
      if (!('log' in entry)) continue
      if (entry.log['type'] === 'test-case-end') return false
      if (entry.log['type'] === 'step' && entry.log['text'] === key) return true
    }
    return false
  }
  const usesAirNext = (from: number): boolean => {
    const next = all.slice(from + 1, from + 40).find(entry => 'packet' in entry && entry.serverbound && !IGNORED.has(entry.packet.name))
    return next !== undefined && 'packet' in next && (next.packet.params as Sayings).transaction?.transaction_data?.action_type === 'click_air'
  }

  /** The key comes up to a frame before the client reads it: who says that it leaves does it then. */
  const saysItLeaves = (from: number): boolean => {
    for (let at = from + 1, inputs = 0; at < all.length && inputs < 3; at++) {
      const next = all[at]!
      if (isInput(next)) inputs++
      else if ('packet' in next && next.serverbound && leftBy(next) !== undefined) return true
    }
    return false
  }

  for (const [i, entry] of all.entries()) {
    if ('log' in entry) {
      if (entry.log['key'] === 'use') pressing = entry.log['down'] === true ? 'down' : undefined
      const { type, name, enabled, state, word, alpha, key, down } = entry.log
      if (type === 'test-case-start') {
        last = open = { name: String(name), inputs: 0, differ: 0, near: 0, packets: [], problems: [], noWorld: false }
        result.cases.push(open)
        details = entry.log
        refuse()
        steps.starts(entry.log)
        ticks.set(open, [])
      } else if (type === 'test-case-end') open = undefined
      else if (type === 'step') {
        const text = String(entry.log['text']), next = steps.read(text)
        if (text === 'attack' && !hasAttackKey) client.input.attack(!client.state.input.attack && comesUp(i, 'attack'))
        if (text === 'use' && !hasUseKey) {
          if (useIsDown) did(() => { client.internals.interaction.release() })
          useIsDown = !useIsDown && comesUp(i, 'use')
        }
        if (text === 'key shift' && player.riding && !saysItLeaves(i)) client.state.input.dismount = true
        // the vanilla client has sent nothing for the last one
        if (next?.length) { for (const { by, does } of parts) if (!by) did(does); parts = next }
        const kind = text.replace(/\d+/g, '#')
        if (!next) unplayed[kind] = (unplayed[kind] ?? 0) + 1
      // a craft without its end is of an older observer
      } else if (type === 'craft-start' || type === 'craft') { parts = steps.craft({ ...details, ...entry.log })
      } else if (type === undefined) steps.note(entry.log)
      else if (type === 'auto-jump') physics.autoJump = enabled === true
      else if (type === 'input' && key === 'dismount' && down === true) client.state.input.dismount ||= !saysItLeaves(i)
      else if (type === 'input' && key === 'use' && down === false) { if (!using) did(() => { client.internals.interaction.release() }) }
      else if (type === 'input' && key === 'attack') client.input.attack(down === true)
      // the observer's client draws no frames while it steps the ticks itself
      else if (type === 'lockstep') physics.drawsFrames = state !== 'on'
      else if (type === 'big-wave-roll' && typeof word === 'number') physics.waves.push(Math.fround(word * 2 ** -32))
      // the ticks of one frame have none between them
      else if (type === 'frame' && typeof alpha === 'number') physics.frames.push(alpha, ...Array<undefined>(Number(entry.log['ticks']) - 1).fill(undefined))
      continue
    }
    const { serverbound, packet: { name, params }, bytes } = entry
    // on the other server it is another client, that logs in
    if (transferred && open && name === 'request_network_settings') {
      connection.sent.length = 0
      client.step()
      tick.ours.push(...others((connection.sent as PacketOut[]).filter(sent => sent.name !== 'player_auth_input')))
      ticks.get(open)!.push(tick)
      break
    }
    transferred ||= name === 'transfer'
    if (serverbound) ticked = entry.time + READING
    else came.set(params, entry.time)
    if (!serverbound) {
      // the server may answer before the next input: this client has yet to close it then
      if (name === 'container_close' && closing) { closed = params; continue }
      if (entry.within) { within.push(entry.packet as PacketIn); continue }
      for (const { request_id: id } of answersOf(entry)) answered.add(id)
      if (entry.unread !== undefined) {
        const answers = readResponses(params as Parameters<typeof readResponses>[0]), emptied = [...client.state.inventory.emptied].filter(([, by]) => answers.some(({ id }) => id === by))
        unreadYet.push({ until: entry.unread, answers, emptied })
      }
      const now = ticked
      ticked = entry.time
      connection.receive(name as keyof PacketsIn, params)
      ticked = now
      if (name === 'entity_event' && params.event_id === 'death_animation' && BigInt(params.runtime_entity_id) === player.entityId) dead = true
      if (name === 'change_dimension') Object.assign(loaded, { world: false, screen: false })
      if (name === 'play_status' && params.status === 'player_spawn') { connection.emit('spawn'); spawned = true }
      continue
    }
    if (name !== 'player_auth_input') {
      if (!IGNORED.has(name)) tick.vanilla.push({ name, params, bytes })
      if (leftBy(entry) !== undefined && player.riding) client.state.input.dismount = true
      if (name === 'player_action' && /^(start|stop)_item_use_on$/.test(String(params.action))) using = params.action === 'start_item_use_on'
      if (name === 'player_action' && params.action === 'dimension_change_ack') loaded.world = true
      if (name === 'serverbound_loading_screen' && params.type === 2) loaded.screen = true
      for (const { request_id: id } of requestsOf(entry)) asked.add(id)
      if (name === 'item_stack_request') request ??= (params as { requests?: Array<{ request_id: number }> }).requests?.[0]?.request_id
      const [named] = (params as { requests?: Array<{ custom_names: string[] }> }).requests?.[0]?.custom_names ?? []
      if (named !== undefined) steps.typed(named)
      const { transaction } = params as Sayings, id = transaction?.legacy?.legacy_request_id ?? transaction?.legacy_request_id
      // a book is signed with an id too, and a tool wears with one
      if (id && (transaction?.transaction_type === 'normal' || transaction?.transaction_data?.action_type === 'break_block')) legacy ??= id
      if (name === 'book_edit' && 'title' in params) steps.titled(String(params.title))
      const moment = name === 'serverbound_cursor_item_drag' ? `drag ${String(params.state)}` : name
      if (OF_STEPS.has(moment) || (name === 'animate' && parts[0]?.by === name)) playPart(moment, (params as { requests?: StackRequest[] }).requests)
      if (name === 'container_close') closing = true
      if (transaction?.transaction_data?.action_type === 'click_block' && !clicked?.places) clicked = { use: transaction.transaction_data, places: changesIn(transaction).length > 0 }
      // the user does it before the next input, when the client has read what the server said
      let deed = deedOf(client, name, params)
      if (hasAttackKey && transaction?.transaction_data?.action_type === 'attack') deed = () => {}
      // these wait for no tick: the server may answer before the next one
      if (AT_ONCE.has(name) && deed) {
        connection.sent.length = 0
        deed()
        tick.ours.push(...connection.sent.map(packet => bytesOf(packet as PacketOut)))
        continue
      }
      const use = transaction?.transaction_type === 'item_use' ? transaction.transaction_data : undefined
      if (use?.action_type === 'click_block' && use.trigger_type === undefined) {
        if (pressing === 'clicked') deed = () => {}
        // one that fails goes with the use in the air
        else if (!changesIn(transaction!).length && usesAirNext(i)) deed = undefined
        if (pressing) pressing = 'clicked'
      }
      if (dead && name === 'level_sound_event') {
        // the body disappears some ticks after the death
        if (params.sound_id === 'Disappeared') {
          rest()
          for (let ticks = 0; player.vanishes !== undefined && ticks <= 20; ticks++) rest()
        }
        continue
      }
      if (dead && DEAD.has(name === 'player_action' ? params.action : name)) {
        rest(name === 'respawn' ? deed : undefined)
        if (name === 'player_action' && params.action === 'respawn') dead = false
        continue
      }
      // the key came up in a frame before the tick, in which the client had yet to say what is in the hand
      if (deed && name === 'player_action' && params.action === 'stop_item_use_on' && !tick.vanilla.some(said => said.name === 'mob_equipment' || (said.params as Sayings).action === 'start_item_use_on')) {
        before.push(deed)
        continue
      }
      // the use in the air that goes with a placement is not another one of the user's
      const goesWith = placed && transaction?.transaction_data?.action_type === 'click_air'
      placed ||= transaction?.transaction_data?.action_type === 'click_block' && changesIn(transaction).length > 0
      if (deed && !goesWith) {
        const stop = client.input.onTick(() => {
          stop()
          if (id) client.state.requests.lastLegacy = id + 2
          // the key goes down in a frame, before the tick that it is done in here
          const now = ticked
          ticked = entry.time + READING
          deed()
          ticked = now
        })
      }
      continue
    }
    if (!spawned) continue
    // the client counts its ticks from when it was started
    if (!started) {
      started = true
      player.tick = BigInt(params.tick)
      // the same for the whole session, and not the same in all of them
      if (client.state.globals.registry.version['<']('1.19.50')) client.state.input.interactionModel = (params as { interaction_model?: 'touch' | 'crosshair' }).interaction_model
    }
    // no input while the player is dead in another dimension, but the ticks go on
    else if (rested || BigInt(params.tick) > lastTick + 1n) player.tick = BigInt(params.tick)
    rested = false
    lastTick = BigInt(params.tick)

    const vanilla = params as unknown as Record<string, unknown>
    press(client, vanilla)
    const turned = client.input.onTick(() => {
      turned()
      look(client, vanilla)
    })
    const { item_stack_request: asks, transaction: breaks } = params as Pick<Sayings, 'transaction'> & { item_stack_request?: { request_id: number } }
    const wears = breaks?.legacy?.legacy_request_id
    if (asks) {
      client.state.requests.last = asks.request_id + 2
      asked.add(asks.request_id)
    }
    if (wears) client.state.requests.lastLegacy = wears + 2
    connection.sent.length = 0
    for (const does of before.splice(0)) does()
    if (within.length) {
      const stop = client.input.onTick(() => {
        stop()
        for (const packet of within.splice(0)) applyPacket(client.state, packet)
        client.internals.stacks.settle()
      })
    }
    if (!saysWaves) physics.waves = [waves.has(Number(params.tick)) ? 0 : 1]
    place = params.position
    if (clicked) client.state.input.camera.eyes = eyesAt(client.state, clicked.use)
    clicked = undefined
    client.step()
    readUntil(Number(params.tick))
    closing = placed = false
    if (closed) connection.receive('container_close', closed)
    closed = undefined
    request = legacy = undefined
    const sent = connection.sent.map(packet => packet as PacketOut), at = sent.findIndex(packet => packet.name === 'player_auth_input')
    tick.tick = BigInt(params.tick)
    tick.ours.push(...others(sent.slice(0, at)))
    const steered = saysWaves ? undefined : physics['body'].vehicle, buoyancy = steered?.predicted ? steered.boat?.buoyancy : undefined
    if (steered && buoyancy) {
      const { x, z } = steered.vel, speed = Math.fround(Math.sqrt(x * x + z * z)), ridesFirst = client.state.globals.registry.version['>=']('1.20.61')
      const told = tick.vanilla.findLast(({ name }) => name === 'move_entity')?.params as { position: Vec3 } | undefined
      const now: BoatTick = { tick: Number(params.tick), speed, ...(ridesFirst && { exact: params.position.y, rises: (params.delta as Vec3).y }) }
      if (!ride) result.rides.push(ride = { height: told?.position.y ?? (ridesFirst ? steered.posPrev?.y ?? steered.pos.y : Math.fround(params.position.y - SEAT)), timer: buoyancy.timer - 0.05, ticks: [] })
      else if (!ridesFirst) Object.assign(ride.ticks.at(-1)!, { exact: told?.position.y, shown: params.position.y - SEAT })
      ride.ticks.push(now)
    } else ride = undefined
    for (const { name: by, params: said } of sent) {
      const { requests = [], item_stack_request: worn } = said as { requests?: Asks, item_stack_request?: Asks[number] }
      for (const { request_id: id } of by === 'item_stack_request' ? requests : worn ? [worn] : []) if (!asked.has(id) || answered.has(id)) unanswered.push(id)
    }
    if (sent[at]) {
      const mine = bytesOf(sent[at]), ours = wire.read(mine.bytes).params as unknown as Record<string, unknown>
      result.rows.push({ tick: Number(params.tick), case: open?.name ?? '', vanilla, ours, differs: mine.bytes.equals(bytes) ? [] : inputDifferences(vanilla, ours), onGround: physics['body'].onGround === true })
    }
    const problems = client.problems.splice(0).map(({ message }) => message), now = open ?? last
    if (now) {
      if (guessesTime) {
        tick.ours = tick.ours.map(one => {
          const seated = SEATED.has(kindOf(one)), like = (seated || (rode && AFTER.has(kindOf(one)))) && tick.vanilla.find(other => kindOf(other) === kindOf(one))
          return like ? bytesOf(nearly(one as PacketOut, like.params as unknown as Record<string, unknown>, seated ? NEAR : SLIP)) : one
        })
      }
      ticks.get(now)!.push(tick)
      now.problems.push(...problems)
    }
    if (open) {
      open.inputs++
      rode = player.riding !== undefined || (rode && open.inputs > 1)
      const mine = bytesOf(sent[at]!), near = guessesTime && rode && !mine.bytes.equals(bytes) && bytesOf(nearly(sent[at]!, vanilla)).bytes.equals(bytes)
      if (near) open.near++
      else if (!mine.bytes.equals(bytes)) {
        const ours = wire.read(mine.bytes).params as unknown as Record<string, unknown>, differs = inputDifferences(vanilla, ours)
        const input = { at: open.inputs, tick: String(params.tick), differs, detail: detailOf(vanilla, ours, differs) }, noWorld = () => lacksBlocks(client.state.world, params.position)
        if (onlyDigs(differs)) {
          const [theirs, own] = [vanilla, ours].map(({ block_action: actions = [], transaction }) => [...actions as unknown[], ...(transaction ? [transaction] : [])]) as [unknown[], unknown[]]
          if (!digs.has(open)) digs.set(open, { said: [], input, noWorld: noWorld() })
          digs.get(open)!.said.push({ tick: BigInt(params.tick), vanilla: theirs, ours: own })
        } else {
          open.differ++
          if (!open.input) Object.assign(open, { input, noWorld: noWorld() })
        }
      }
    }
    if (!open) {
      if (last) after.set(last, { tick: BigInt(params.tick) + 1n, ours: others(sent.slice(at + 1)) })
      last = undefined
      refuse()
    }
    tick = { tick: 0n, vanilla: [], ours: others(sent.slice(at + 1)) }
  }
  for (const [one, of] of ticks) one.packets = packetDifferences(of, after.get(one))
  for (const [one, { said, input, noWorld }] of digs) {
    if (digsByFrame(said)) { one.near += said.length; continue }
    one.differ += said.length
    if (!one.input || one.input.at > input.at) Object.assign(one, { input, noWorld })
  }
  for (const waiting of client.state.world.waiting) for (const hash of waiting.hashes) if (!client.state.world.blobs.has(hash)) missing.add(hash)
  result.missingBlobs = missing.size
  client.disconnect()
  return result
}
