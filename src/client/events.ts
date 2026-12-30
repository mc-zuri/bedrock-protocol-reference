// Tells what has happened: worked out after each tick from what has changed, and only for what somebody listens to.
import type { Client } from './client.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { PacketIn } from '../protocol/wire.ts'
import type { ChatMessage, TitleState } from '../state/chat.ts'
import type { BossBar } from '../state/bosses.ts'
import type { Item } from '../protocol/items.ts'
import type { Window } from '../state/screen.ts'
import type { Entity } from '../state/state.ts'
import type { ActionError } from '../errors.ts'
import { shortName } from '../protocol/items.ts'
import { feetOf } from '../state/player.ts'
import type { Block } from '../state/world.ts'
import type { OnlinePlayer } from './players.ts'
import type { Wait } from './waiter.ts'
import { particleOf } from './particles.ts'
import type { PathStep } from './path-steps.ts'

/** The player, where the event has found it: its feet. */
interface Here { position: Vec3 }

/** Named after what it is about and what happens to it: `entityDie`. A verb alone is for the player itself: `die`. */
export interface ClientEvents {
  /** The player is in the world. */
  spawn: Here
  die: Here
  respawn: Here
  /** The player lies in a bed. */
  sleep: Here
  /** It has got up. */
  wake: Here
  healthChange: { health: number | undefined, food: number | undefined, saturation: number | undefined }
  experienceChange: { level: number | undefined, experience: number | undefined }
  /** The ticks of air that are left. */
  airChange: { air: number | undefined }
  chat: ChatMessage
  titleChange: Readonly<TitleState>
  entitySpawn: { id: bigint, entity: Entity }
  /** It has been killed: it is removed after its animation. */
  entityDie: { id: bigint, entity: Entity }
  /** It is gone: killed, picked up, or too far away. */
  entityRemove: { id: bigint, entity: Entity }
  /** `id` is that of the entity that lies there. */
  itemDrop: { id: bigint, item: Item, position: Vec3 }
  itemPickup: { id: bigint, item: Item | undefined, by: bigint }
  playerJoin: { player: OnlinePlayer }
  playerLeave: { player: OnlinePlayer }
  screenOpen: { window: Window }
  screenClose: { window: Window }
  weatherChange: { isRaining: boolean, isThundering: boolean }
  bossBarChange: { id: bigint, bar: BossBar }
  bossBarRemove: { id: bigint, bar: BossBar }
  /** The server has changed a block: undefined where the client has not got it. */
  blockChange: { position: Vec3, block: Block | undefined }
  /** Blocks of a column have come: all of it before 1.18, and from then on some of its sections. In chunks, not blocks. */
  columnLoad: { x: number, z: number }
  /** It is too far away, or in the dimension that the player has left. */
  columnRemove: { x: number, z: number }
  /** The server has put the player elsewhere than the client had it: its feet. */
  moveCorrection: Here
  /** The way that `player.goto` takes, from where the player is: nothing when it has ended. Not complete: as near as the search has got so far. */
  pathChange: { path: PathStep[], isComplete: boolean }
  /** How far `player.build` is, in cells. `scaffold` is what it still has to take away: a build that goes on later wants it. */
  buildProgress: { done: number, total: number, scaffold: Vec3[] }
  soundPlay: { name: string, position: Vec3, volume?: number, pitch?: number, entityType?: string }
  /** `block` is what a block is broken into, `entityId` the dragon that breathes. */
  particleSpawn: { name: string, position: Vec3, block?: string, entityId?: bigint }
  /** The connection has ended: nothing comes after it. */
  disconnect: { error: ActionError }
}

type Name = keyof ClientEvents
type Listener<N extends Name> = (event: ClientEvents[N]) => void
/** Gives what has happened since it was asked the last time. */
type Watch<T> = () => T[]

/** What one of these gives when it is another than before; undefined says nothing. */
function turned<S extends string | number | boolean, T> (value: () => S, tell: (now: S) => T[]): Watch<T> {
  let last = value()
  return () => {
    const now = value()
    if (now === last) return []
    last = now
    return tell(now)
  }
}

/** The ones that are new, or that are gone. */
function moved<K, V> (all: () => ReadonlyMap<K, V>, which: 'new' | 'gone'): Watch<[K, V]> {
  let last = new Map(all())
  return () => {
    const now = new Map(all()), [from, to] = which === 'new' ? [now, last] : [last, now]
    last = now
    return [...from].filter(([key]) => !to.has(key))
  }
}

const told = <A, B> (watch: Watch<A>, tell: (one: A) => B): Watch<B> => () => watch().map(tell)

/** Tells when it becomes so, and where the player is then. */
const becomes = ({ player }: Client, value: () => boolean, so: boolean): Watch<Here> => turned(value, now => now === so ? [{ position: player.position }] : [])

const WATCHES: { [N in Exclude<Name, 'disconnect' | 'soundPlay' | 'particleSpawn' | 'blockChange' | 'moveCorrection' | 'pathChange' | 'buildProgress'>]: (client: Client) => Watch<ClientEvents[N]> } = {
  spawn: client => becomes(client, () => client.spawned, true),
  healthChange: ({ player }) => turned(() => `${player.health} ${player.food} ${player.saturation}`, () => [{ health: player.health, food: player.food, saturation: player.saturation }]),
  experienceChange: ({ player }) => turned(() => `${player.level} ${player.experience}`, () => [{ level: player.level, experience: player.experience }]),
  airChange: ({ player }) => turned(() => player.air ?? '', () => [{ air: player.air }]),
  die: client => becomes(client, () => client.player.isDead, true),
  respawn: client => becomes(client, () => client.player.isDead, false),
  sleep: client => becomes(client, () => client.player.isSleeping, true),
  wake: client => becomes(client, () => client.player.isSleeping, false),
  chat: ({ chat }) => {
    let last = chat.messages.length
    return () => {
      const fresh = chat.messages.slice(last)
      last = chat.messages.length
      return fresh
    }
  },
  titleChange: ({ chat }) => turned(() => JSON.stringify(chat.title), () => [{ ...chat.title }]),
  entitySpawn: ({ state }) => told(moved(() => state.entities, 'new'), ([id, entity]) => ({ id, entity })),
  entityRemove: ({ state }) => told(moved(() => state.entities, 'gone'), ([id, entity]) => ({ id, entity })),
  entityDie: ({ state }) => told(moved(() => new Map([...state.entities].filter(([, { dying }]) => dying)), 'new'), ([id, entity]) => ({ id, entity })),
  itemDrop: ({ state }) => {
    const fresh = moved(() => state.entities, 'new')
    return () => fresh().flatMap(([id, { item, position }]) => item ? [{ id, item, position }] : [])
  },
  itemPickup: ({ state }) => {
    // it goes with the packets that come next, often in the same tick
    const gone = moved(() => state.entities, 'gone')
    return () => gone().flatMap(([id, { item, takenBy }]) => takenBy === undefined ? [] : [{ id, item, by: takenBy }])
  },
  playerJoin: ({ players }) => told(moved(() => new Map(players.all.map(one => [one.uniqueId, one])), 'new'), ([, player]) => ({ player })),
  playerLeave: ({ players }) => told(moved(() => new Map(players.all.map(one => [one.uniqueId, one])), 'gone'), ([, player]) => ({ player })),
  columnLoad: ({ state }) => {
    let last = state.world.loads
    return () => {
      const { loads, loaded } = state.world, since = last
      last = loads
      return loads === since ? [] : [...loaded].filter(([, when]) => when > since).map(([key]) => placeOf(key))
    }
  },
  columnRemove: ({ state }) => told(moved(() => state.world.loaded, 'gone'), ([key]) => placeOf(key)),
  screenOpen: ({ state }) => told(moved(() => windows(state.screen.window), 'new'), ([window]) => ({ window })),
  screenClose: ({ state }) => told(moved(() => windows(state.screen.window), 'gone'), ([window]) => ({ window })),
  weatherChange: ({ world }) => turned(() => `${world.isRaining} ${world.isThundering}`, () => [{ isRaining: world.isRaining, isThundering: world.isThundering }]),
  bossBarChange: ({ state }) => {
    let last = new Map(state.bosses)
    return () => {
      const before = last
      last = new Map(state.bosses)
      return [...last].filter(([id, bar]) => before.get(id) !== bar).map(([id, bar]) => ({ id, bar }))
    }
  },
  bossBarRemove: ({ state }) => told(moved(() => state.bosses, 'gone'), ([id, bar]) => ({ id, bar }))
}

const placeOf = (key: string): { x: number, z: number } => {
  const [x, z] = key.split(' ').map(Number) as [number, number]
  return { x, z }
}

const windows = (window: Window | undefined): Map<Window, true> => new Map(window && [[window, true]])

/** The server says where a sound of a name is in eighths of a block. */
const EIGHTH = 8

export class Events {
  private readonly client: Client
  private readonly listeners = new Map<Name, { watch: Watch<unknown> | undefined, tell: Set<(event: never) => void> }>()
  /** What packets have said that leaves nothing in the state. */
  private readonly said: Array<() => void> = []

  constructor (client: Client) {
    this.client = client
    client.internals.events = { hears: packet => { this.hears(packet) }, notify: () => { this.notify() }, tell: (name, event) => { this.tell(name, event) } }
  }

  /** Listens from now on, until the function that it gives is called. A listener runs after the tick, and may do anything. */
  on<N extends Name> (name: N, listener: Listener<N>): () => void {
    const known = this.listeners.get(name) ?? { watch: name in WATCHES ? WATCHES[name as keyof typeof WATCHES](this.client) : undefined, tell: new Set() }
    this.listeners.set(name, known)
    known.tell.add(listener)
    return () => {
      known.tell.delete(listener)
      // what happens while nobody listens is not told later
      if (!known.tell.size && this.listeners.get(name) === known) this.listeners.delete(name)
    }
  }

  /** Waits for the next one that `test` takes: `await client.events.next('entitySpawn', ({ entity }) => entity.type === 'cow')`. */
  async next<N extends Name> (name: N, test: (event: ClientEvents[N]) => boolean = () => true, wait?: Wait): Promise<ClientEvents[N]> {
    const found: Array<{ event: ClientEvents[N] }> = [], stop = this.on(name, event => { if (test(event)) found.push({ event }) })
    try {
      return (await this.client.until(() => found[0], `the event ${name}`, wait)).event
    } finally { stop() }
  }

  /** A packet of which nothing stays in the state. */
  private hears ({ name, params }: PacketIn): void {
    const later = <N extends Name> (event: N, make: () => ClientEvents[N]) => { if (this.listeners.has(event)) this.said.push(() => { this.tell(event, make()) }) }
    const changed = (position: Vec3 | undefined) => { if (position) later('blockChange', () => ({ position, block: this.client.world.blockAt(position) })) }
    if (name === 'play_sound') {
      const { name: sound, coordinates: { x, y, z }, volume, pitch } = params
      later('soundPlay', () => ({ name: sound, position: { x: x / EIGHTH, y: y / EIGHTH, z: z / EIGHTH }, volume, pitch }))
    } else if (name === 'level_sound_event') later('soundPlay', () => ({ name: String(params.sound_id), position: params.position, entityType: shortName(params.entity_type) }))
    else if (name === 'spawn_particle_effect') later('particleSpawn', () => ({ name: params.particle_name, position: params.position }))
    else if (name === 'level_event' || name === 'entity_event') {
      const particle = this.listeners.has('particleSpawn') && particleOf(this.client.state, { name, params } as PacketIn)
      if (particle) later('particleSpawn', () => particle)
    }
    else if (name === 'correct_player_move_prediction') {
      if (params.prediction_type !== 'vehicle' && params.prediction_type !== 1) later('moveCorrection', () => ({ position: feetOf(params) }))
    } else if (name === 'update_block' || name === 'update_block_synced') changed(params.position ?? params.coordinates)
    else if (name === 'update_subchunk_blocks') for (const { position } of [...params.blocks, ...params.extra]) changed(position)
  }

  /** Tells what the tick has changed. */
  private notify (): void {
    for (const say of this.said.splice(0)) say()
    for (const [name, { watch }] of [...this.listeners]) for (const event of watch?.() ?? []) this.tell(name, event as ClientEvents[Name])
  }

  /** What a listener fails at does not stop the others. */
  private tell<N extends Name> (name: N, event: ClientEvents[N]): void {
    for (const listener of [...this.listeners.get(name)?.tell ?? []] as Array<Listener<N>>) {
      try { listener(event) } catch (error) { this.client.problems.push(error as Error) }
    }
  }
}
