// What differs between the packets of the vanilla client and ours.
export interface Sent { name: string, params: unknown, bytes: Buffer, /** The camera still comes down from what the player has left. */ comesDown?: boolean }

/** Not compared: they follow from the connection, or from what the client has cached, not from what the player does. */
export const IGNORED: ReadonlySet<string> = new Set([
  'login', 'client_to_server_handshake', 'request_network_settings', 'resource_pack_client_response', 'request_chunk_radius', 'set_local_player_as_initialized',
  'client_cache_status', 'client_cache_blob_status', 'subchunk_request', 'tick_sync', 'network_stack_latency', 'serverbound_diagnostics'
])

/**
 * They go with the frames that the vanilla client draws, not with its ticks: the same packet up to so many ticks away is not late or early.
 * A container that the server closes is gone a tick later, with the screen animations off, and so is the screen of a villager that is killed.
 * The loading screen starts with a frame, before or after what the client answers to the packets that come with it.
 * The camera of a frame is between the last two ticks, and what it points at is said in the frame after.
 * The aim assist is cleared in the next frame, which takes some ticks when a world has just loaded: once for all that asked for it until then.
 * The hand is heard on a block in the first frame after 200 ms: on every fourth or fifth tick.
 * 1.16.201 cracks a block, and lets go of it, in its frames with packets of their own.
 * A craft, how the anvil wears, what it costs, and the experience of a furnace, is said in the frame of the click, and its request after the input of the tick.
 */
const AIM = 'client_camera_aim_assist', ORB = 'spawn_experience_orb', LEVELS = 'entity_event player_add_xp_levels', HIT = 'level_sound_event Hit', CRACK = 'player_action continue_break', LET_GO = 'player_action abort_break'
const BY_FRAME: Readonly<Record<string, bigint>> = { [HIT]: 5n, [CRACK]: 2n, [LET_GO]: 1n, [AIM]: 5n, crafting_event: 1n, anvil_damage: 1n, [ORB]: 1n, [LEVELS]: 1n, 'interact mouse_over_entity': 2n, virtual_container_close: 1n, 'container_close none': 1n, serverbound_loading_screen: 0n }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const json = (value: unknown): string => JSON.stringify(value, (_key, v: unknown) => typeof v === 'bigint' ? `${v}n` : Object.is(v, -0) ? '-0' : v) ?? 'undefined'

/** The flags of a player_auth_input: a list, or before that an object. */
export function flagsOf (data: unknown): Set<string> {
  if (Array.isArray(data)) return new Set(data.map(String))
  return new Set(isRecord(data) ? Object.keys(data).filter(name => name !== '_value' && data[name] === true) : [])
}

/** A packet by its name and by what it does: "player_action start_break". */
export function labelOf ({ name, params }: Pick<Sent, 'name' | 'params'>): string {
  if (!isRecord(params)) return name
  const { action, action_id: actionId, transaction } = params
  if (name === 'player_action') return `${name} ${String(action)}`
  if (name === 'container_close' && params['window_id'] === 'none') return `${name} none`
  if (name === 'level_sound_event' && params['entity_type'] === '' && [1, 'Hit'].includes(params['sound_id'] as string)) return HIT
  if (name === 'entity_event' && params['event_id'] === 'player_add_xp_levels') return LEVELS
  if (name === 'interact' || name === 'animate') return `${name} ${String(actionId)}`
  if (name !== 'inventory_transaction' || !isRecord(transaction)) return name
  const { transaction_type: type, transaction_data: data } = transaction
  return [name, type, ...(isRecord(data) && data['action_type'] !== undefined ? [data['action_type']] : [])].join(' ')
}

/** The fields of a player_auth_input that differ. A flag has + when only we have it and - when only vanilla has it. */
export function inputDifferences (vanilla: Readonly<Record<string, unknown>>, ours: Readonly<Record<string, unknown>>): string[] {
  const found = [...new Set([...Object.keys(vanilla), ...Object.keys(ours)])].filter(name => json(vanilla[name]) !== json(ours[name])).flatMap(name => {
    if (name !== 'input_data') return [name]
    const theirs = flagsOf(vanilla[name]), mine = flagsOf(ours[name])
    return [...[...mine].filter(flag => !theirs.has(flag)).map(flag => `+${flag}`), ...[...theirs].filter(flag => !mine.has(flag)).map(flag => `-${flag}`)]
  })
  return found.length ? found : ['the bytes']
}

/** Both values of the first field that differs. */
export function detailOf (vanilla: Readonly<Record<string, unknown>>, ours: Readonly<Record<string, unknown>>, [field = '']: readonly string[]): string {
  return field in vanilla || field in ours ? `${field}: vanilla ${json(vanilla[field])}, ours ${json(ours[field])}` : field
}

/** What two inputs of a tick say of blocks: their actions, and the transaction that breaks one. */
export interface Digs { tick: bigint, vanilla: readonly unknown[], ours: readonly unknown[] }

/** Whether two inputs differ in nothing but what they say of blocks. */
export const onlyDigs = (differs: readonly string[]): boolean => differs.length > 0 && differs.every(field => /^([+-]?(block_action|item_interact)|transaction)$/.test(field))

type Dig = { tick: bigint, action: unknown, at: string, broken: number }

/** Who begins a tick earlier has broken a tick more of the block when it lets go: the face says how many percent. */
function letsGoAfter (theirs: readonly Dig[], ours: readonly Dig[]): boolean {
  const of = (digs: readonly Dig[], action: RegExp, at?: string) => digs.find(dig => action.test(String(dig.action)) && (at === undefined || dig.at === at))
  const [end, mine] = [of(theirs, /^abort_break$/), of(ours, /^abort_break$/)]
  const [from, since] = [of(theirs, /^(start|continue)_break$/, end?.at), of(ours, /^(start|continue)_break$/, mine?.at)]
  if (!end || !mine || !from || !since || end.at !== mine.at) return false
  const more = Number(from.tick - since.tick), ticks = Number(mine.tick - since.tick) - 1
  return Math.abs(more) === 1 && Math.abs(mine.broken - end.broken - more * mine.broken / ticks) <= 1
}

/** The client digs in its frames, of which a tick has one, two or none: it says the same a tick earlier or later, and cracks the block more or less often. */
export function digsByFrame (inputs: readonly Digs[]): boolean {
  const said = (side: 'vanilla' | 'ours') => inputs.flatMap(({ tick, [side]: actions }) => actions.map(one => {
    const { action, position, face } = isRecord(one) ? one : {}
    return { tick, text: json(one), action, at: json(position), broken: Number(face) }
  }))
  const ours = said('ours'), later = letsGoAfter(said('vanilla'), ours)
  const left = said('vanilla').filter(({ tick, text }) => {
    const at = ours.findIndex(one => one.text === text && Math.abs(Number(one.tick - tick)) <= 1)
    if (at >= 0) ours.splice(at, 1)
    return at < 0
  })
  return [...left, ...ours].every(({ action }) => action === 'crack_break' || (later && action === 'abort_break'))
}

/** The point in which the crosshair meets an entity follows from the camera, which turns between the ticks. */
const POINTS: Readonly<Record<string, number>> = { position: 0.6, click_pos: 0.6 }
/** While the camera comes down from the saddle the crosshair goes over the back of the horse, which is so long. */
const BACK = 1.6
/** What a tick breaks of a block that takes 15 of them, in percent: the client counts it by its frames. */
const BROKEN = 7
/** How loud a splash is comes of a speed that no packet says. */
const LOUDNESS = 1
/** A rod is cast along the camera, which has turned a last bit further than the tick says. */
const CAST = 1e-7

/** The client makes one up for each command. */
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/

/** The same, but for what lies between the ticks or in the last digits. */
function alike (a: Sent, b: Sent): boolean {
  if (a.bytes.equals(b.bytes)) return true
  const label = labelOf(a)
  if (label !== labelOf(b) || !/^(interact mouse_over_entity|inventory_transaction item_use_on_entity (interact|attack)|inventory_transaction item_use click_block|command_request|level_sound_event|anvil_damage|map_create_locked_copy|player_action abort_break)$/.test(label)) return false
  // whether the anvil wears is a roll of the dice
  if (label === 'anvil_damage') return isRecord(a.params) && isRecord(b.params) && json(a.params['position']) === json(b.params['position'])
  // the client makes up the id of the copy
  if (label === 'map_create_locked_copy') return isRecord(a.params) && isRecord(b.params) && json(a.params['original_map_id']) === json(b.params['original_map_id'])
  const sound = label === 'level_sound_event'
  const cast = sound && isRecord(a.params) && a.params['sound_id'] === 'Throw'
  if (sound && isRecord(a.params) && a.params['sound_id'] !== 'Splash' && !cast) return false
  const same = (one: unknown, other: unknown, far = 0): boolean => {
    if (typeof one === 'number' && typeof other === 'number') return Math.abs(one - other) <= far
    if (label === 'command_request' && typeof one === 'string' && UUID.test(one) && typeof other === 'string') return UUID.test(other)
    if (!isRecord(one) || !isRecord(other)) return json(one) === json(other)
    return Object.keys({ ...one, ...other }).every(key => same(one[key], other[key], cast ? key === 'x' || key === 'z' ? CAST : 0 : sound ? key === 'extra_data' ? LOUDNESS : 0 : label === LET_GO ? key === 'face' ? BROKEN : 0 : key in POINTS ? a.comesDown && b.comesDown ? BACK : POINTS[key] : far))
  }
  return same(a.params, b.params)
}

/** The other packets of a case, by the tick before whose input they are sent. */
export interface Tick { tick: bigint, vanilla: Sent[], ours: Sent[] }

/** Said in each frame: by who mines, and by who is dead with the game rule for the respawn. */
const OFTEN: ReadonlySet<string> = new Set(['animate swing_arm', 'respawn'])

const TARGET = 'interact mouse_over_entity'
/** The most ticks after which a target is said again. */
const AGAIN = 5
const targetOf = ({ params }: Sent): number => isRecord(params) ? Number(params['target_entity_id'] ?? params['target_runtime_entity_id']) : 0

/** A target, when it was said first, and the ones after it that say the same. */
interface Naming { id: number, tick: bigint, first: Sent, again: Array<{ sent: Sent, after: number }>, gone?: Sent }

function namings (ticks: readonly Tick[], side: 'vanilla' | 'ours'): Naming[] {
  const out: Naming[] = []
  let now: Naming | undefined
  for (const { tick, [side]: packets } of ticks) {
    for (const sent of packets) {
      if (labelOf(sent) !== TARGET || !isRecord(sent.params)) continue
      const id = targetOf(sent)
      if (id === now?.id) now.again.push({ sent, after: Number(tick - now.tick) })
      else if (id !== 0) out.push(now = { id, tick, first: sent, again: [] })
      else {
        if (now && tick - now.tick <= 1n) now.gone = sent
        now = undefined
      }
    }
  }
  return out
}

/**
 * What only the frames decide, which nothing in a recording says: a target that is said again right after its first time, and one that
 * is gone within a tick. It is said again after one to five ticks: more than two only count when the other side says it again too.
 */
function betweenTicks (ticks: readonly Tick[]): Record<'vanilla' | 'ours', Set<Sent>> {
  const [vanilla, ours] = [namings(ticks, 'vanilla'), namings(ticks, 'ours')]
  const soon = ({ again }: Naming) => again.some(({ after }) => after <= AGAIN)
  const of = (own: Naming[], others: Naming[]) => new Set(own.flatMap(naming => {
    const like = others.find(({ id, tick }) => id === naming.id && Math.abs(Number(tick - naming.tick)) <= 2)
    return [...naming.gone ? [naming.first, naming.gone] : [], ...naming.again.filter(({ after }, i) => after <= 2 || (i === 0 && after <= AGAIN && like && soon(like))).map(({ sent }) => sent)]
  }))
  return { vanilla: of(vanilla, ours), ours: of(ours, vanilla) }
}

/** With a mark on the targets of the tick in which the player gets off, and of the two after it. */
function afterRides (ticks: readonly Tick[]): Tick[] {
  const marked = (side: 'vanilla' | 'ours') => {
    let left: bigint | undefined
    return ticks.map(({ tick, [side]: packets }) => packets.map(sent => {
      if (labelOf(sent) === 'interact leave_vehicle') left = tick
      return labelOf(sent) === TARGET && left !== undefined && tick - left <= 2n ? { ...sent, comesDown: true } : sent
    }))
  }
  const [vanilla, ours] = [marked('vanilla'), marked('ours')]
  return ticks.map(({ tick }, i) => ({ tick, vanilla: vanilla[i]!, ours: ours[i]! }))
}

/** The held use key tries to build in each frame: of a tick only the first try counts, and none after a block or the press, nor in the tick after a block. Without a block in the hand nothing can come of it. */
function triesAgain (ticks: readonly Tick[], side: 'vanilla' | 'ours'): Set<Sent> {
  let built = false
  return new Set(ticks.flatMap(({ [side]: packets }) => {
    const before = built
    const clicks = packets.filter(sent => labelOf(sent) === 'inventory_transaction item_use click_block')
    built = clicks.some(({ params }) => /"(inventory_)?actions":\[\{/.test(json(params)))
    return clicks.filter(({ params }, i) => {
      const text = json(params)
      const fails = text.includes('"trigger_type"') ? /"trigger_type":"simulation_tick".*"client_prediction":"failure"/ : /"(inventory_)?actions":\[\]/
      return fails.test(text) && (i > 0 || before || /"held_item":\{[^{}]*"block_runtime_id":0\b/.test(text))
    })
  }))
}

/**
 * What differs in them, each difference once: "missing" when only vanilla sent the packet, "extra" when only we did, "differs" when both
 * sent it with other contents, "late" or "early" when it is the same on another tick, and "order". `after`: what we sent when they were
 * over, in which a frame of theirs may have its like.
 */
export function packetDifferences (compared: readonly Tick[], after?: Pick<Tick, 'tick' | 'ours'>): string[] {
  const all = afterRides(compared)
  const between = betweenTicks(all)
  const [theirs, own] = (['vanilla', 'ours'] as const).map(side => between[side].union(triesAgain(all, side))) as [Set<Sent>, Set<Sent>]
  // who mines swings in each frame: twice or more in a tick
  const swings = new Set<string>(), once = (sent: Sent): boolean => !OFTEN.has(labelOf(sent)) || (!swings.has(sent.bytes.toString('hex')) && Boolean(swings.add(sent.bytes.toString('hex'))))
  const of = (packets: Sent[], frames: Set<Sent>): Sent[] => { swings.clear(); return packets.filter(sent => !frames.has(sent) && once(sent)) }
  const ticks = all.map(({ tick, vanilla, ours }) => ({ tick, vanilla: of(vanilla, theirs), ours: of(ours, own) }))
  const found = new Set<string>()
  const vanilla: Array<Sent & { tick: bigint }> = [], ours: Array<Sent & { tick: bigint }> = []
  for (const at of ticks) {
    const mine = [...at.ours], theirs = at.vanilla.filter(sent => {
      const same = mine.findIndex(one => alike(one, sent))
      if (same >= 0) mine.splice(same, 1)
      return same < 0
    })
    const [first, second] = [at.ours, at.vanilla].map(all => all.filter(sent => !(labelOf(sent) in BY_FRAME))) as [Sent[], Sent[]]
    if (!mine.length && !theirs.length && first.some((one, i) => !alike(one, second[i]!))) found.add(`order of ${at.vanilla.map(labelOf).join(', ')}`)
    vanilla.push(...theirs.map(sent => ({ ...sent, tick: at.tick })))
    ours.push(...mine.map(sent => ({ ...sent, tick: at.tick })))
  }
  const take = (is: (sent: Sent & { tick: bigint }) => boolean) => { const at = ours.findIndex(is); return at < 0 ? undefined : ours.splice(at, 1)[0] }
  const left = vanilla.filter(sent => {
    const same = take(one => alike(one, sent))
    if (same && (same.tick > sent.tick ? same.tick - sent.tick : sent.tick - same.tick) > (BY_FRAME[labelOf(sent)] ?? 0n)) found.add(`${same.tick > sent.tick ? 'late' : 'early'} ${labelOf(sent)}`)
    return !same && !after?.ours.some(one => alike(one, sent) && after.tick - sent.tick <= (BY_FRAME[labelOf(sent)] ?? -1n))
  })
  // what is left may have its like among those that only the frames decide
  const brief = (side: 'vanilla' | 'ours', frames: Set<Sent>) => all.flatMap(({ tick, [side]: packets }) => packets.filter(sent => frames.has(sent)).map(sent => ({ ...sent, tick })))
  const hasLike = (others: Array<Sent & { tick: bigint }>) => (sent: Sent & { tick: bigint }): boolean => {
    const at = others.findIndex(one => alike(one, sent) && Math.abs(Number(one.tick - sent.tick)) <= Number(BY_FRAME[labelOf(sent)] ?? 0n))
    if (at >= 0) others.splice(at, 1)
    return at >= 0
  }
  const ourBrief = hasLike(brief('ours', own)), theirBrief = hasLike(brief('vanilla', theirs))
  // one sound, or crack, more or less on the same block, and once for all in a frame
  const heardBy = (side: 'vanilla' | 'ours') => (sent: Sent & { tick: bigint }): boolean => [HIT, CRACK, AIM].includes(labelOf(sent)) && all.some(({ tick, [side]: packets }) => Math.abs(Number(tick - sent.tick)) <= Number(BY_FRAME[labelOf(sent)]) && packets.some(one => alike(one, sent)))
  // the like of a target that we say twice stands for both
  const twice = (sent: Sent & { tick: bigint }): boolean => {
    if (labelOf(sent) === TARGET) take(one => labelOf(one) === TARGET && targetOf(one) === targetOf(sent) && one.tick <= sent.tick && sent.tick - one.tick <= 2n)
    return true
  }
  for (const sent of left.filter(sent => !(ourBrief(sent) && twice(sent)) && !heardBy('ours')(sent))) found.add(`${take(other => labelOf(other) === labelOf(sent)) ? 'differs' : 'missing'} ${labelOf(sent)}`)
  // whether something smelted gives experience is a roll of the dice, which we do not make
  for (const sent of ours.filter(sent => labelOf(sent) !== ORB && !theirBrief(sent) && !heardBy('vanilla')(sent))) found.add(`extra ${labelOf(sent)}`)
  return [...found]
}
