// What differs between the packets of the vanilla client and ours.
export interface Sent { name: string, params: unknown, bytes: Buffer }

/** Not compared: they follow from the connection, or from what the client has cached, not from what the player does. */
export const IGNORED: ReadonlySet<string> = new Set([
  'login', 'client_to_server_handshake', 'request_network_settings', 'resource_pack_client_response', 'request_chunk_radius', 'set_local_player_as_initialized',
  'client_cache_status', 'client_cache_blob_status', 'subchunk_request', 'tick_sync', 'network_stack_latency', 'serverbound_diagnostics'
])

/** They go with the frames that the vanilla client draws, not with its ticks: the same packet up to so many ticks away is not late or early. */
const BY_FRAME: Readonly<Record<string, bigint>> = { client_camera_aim_assist: 2n }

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

/** The other packets of a case, by the tick before whose input they are sent. */
export interface Tick { tick: bigint, vanilla: Sent[], ours: Sent[] }

/**
 * What differs in them, each difference once: "missing" when only vanilla sent the packet, "extra" when only we did, "differs" when both
 * sent it with other contents, "late" or "early" when it is the same on another tick, and "order".
 */
export function packetDifferences (ticks: readonly Tick[]): string[] {
  const found = new Set<string>()
  const vanilla: Array<Sent & { tick: bigint }> = [], ours: Array<Sent & { tick: bigint }> = []
  for (const at of ticks) {
    const mine = [...at.ours], theirs = at.vanilla.filter(sent => {
      const same = mine.findIndex(({ bytes }) => bytes.equals(sent.bytes))
      if (same >= 0) mine.splice(same, 1)
      return same < 0
    })
    const [first, second] = [at.ours, at.vanilla].map(all => all.filter(({ name }) => !(name in BY_FRAME))) as [Sent[], Sent[]]
    if (!mine.length && !theirs.length && first.some(({ bytes }, i) => !bytes.equals(second[i]!.bytes))) found.add(`order of ${at.vanilla.map(labelOf).join(', ')}`)
    vanilla.push(...theirs.map(sent => ({ ...sent, tick: at.tick })))
    ours.push(...mine.map(sent => ({ ...sent, tick: at.tick })))
  }
  const take = (is: (sent: Sent) => boolean) => { const at = ours.findIndex(is); return at < 0 ? undefined : ours.splice(at, 1)[0] }
  const left = vanilla.filter(sent => {
    const same = take(({ bytes }) => bytes.equals(sent.bytes))
    if (same && (same.tick > sent.tick ? same.tick - sent.tick : sent.tick - same.tick) > (BY_FRAME[sent.name] ?? 0n)) found.add(`${same.tick > sent.tick ? 'late' : 'early'} ${labelOf(sent)}`)
    return !same
  })
  for (const sent of left) found.add(`${take(other => labelOf(other) === labelOf(sent)) ? 'differs' : 'missing'} ${labelOf(sent)}`)
  for (const sent of ours) found.add(`extra ${labelOf(sent)}`)
  return [...found]
}
