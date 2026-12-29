// Tells what has happened: worked out after each tick from what has changed, and only for what somebody listens to.
import type { Client } from './client.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { PacketIn } from '../protocol/wire.ts'
import type { ChatMessage, TitleState } from '../state/chat.ts'
import type { BossBar } from '../state/bosses.ts'
import type { Item } from '../protocol/items.ts'
import type { Window } from '../state/screen.ts'
import type { Entity } from '../state/state.ts'
import { shortName } from '../protocol/items.ts'
import type { Block } from '../state/world.ts'
import type { OnlinePlayer } from './players.ts'
import type { Wait } from './waiter.ts'

export interface ClientEvents {
  /** The player is in the world. */
  spawn: undefined
  health: { health: number | undefined, food: number | undefined, saturation: number | undefined }
  experience: { level: number | undefined, experience: number | undefined }
  /** The ticks of air that are left. */
  air: number | undefined
  death: undefined
  respawn: undefined
  /** The player lies in a bed. */
  sleep: undefined
  /** It has got up. */
  wake: undefined
  chat: ChatMessage
  title: Readonly<TitleState>
  entitySpawn: { id: bigint, entity: Entity }
  /** It is gone: killed, picked up, or too far away. */
  entityGone: { id: bigint, entity: Entity }
  /** It has been killed: it is gone after its animation. */
  entityDead: { id: bigint, entity: Entity }
  itemDrop: { id: bigint, item: Item, position: Vec3 }
  itemPickup: { id: bigint, item: Item | undefined, by: bigint }
  playerJoined: OnlinePlayer
  playerLeft: OnlinePlayer
  windowOpen: Window
  windowClose: Window
  weather: { raining: boolean, thundering: boolean }
  bossBar: { id: bigint, bar: BossBar }
  bossBarGone: { id: bigint }
  /** The server has changed a block; its name is undefined where the client has not got it. */
  blockChange: { position: Vec3, block: Block | undefined }
  sound: { name: string, position: Vec3, volume?: number, pitch?: number, entityType?: string }
  particle: { name: string, position: Vec3 }
  /** The connection has ended: nothing comes after it. */
  end: Error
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

const WATCHES: { [N in Exclude<Name, 'end' | 'sound' | 'particle' | 'blockChange'>]: (client: Client) => Watch<ClientEvents[N]> } = {
  spawn: client => turned(() => client.spawned, spawned => spawned ? [undefined] : []),
  health: ({ player }) => turned(() => `${player.health} ${player.food} ${player.saturation}`, () => [{ health: player.health, food: player.food, saturation: player.saturation }]),
  experience: ({ player }) => turned(() => `${player.level} ${player.experience}`, () => [{ level: player.level, experience: player.experience }]),
  air: ({ player }) => turned(() => player.air ?? '', () => [player.air]),
  death: ({ player }) => turned(() => player.isDead, dead => dead ? [undefined] : []),
  respawn: ({ player }) => turned(() => player.isDead, dead => dead ? [] : [undefined]),
  sleep: ({ player }) => turned(() => player.isSleeping, sleeping => sleeping ? [undefined] : []),
  wake: ({ player }) => turned(() => player.isSleeping, sleeping => sleeping ? [] : [undefined]),
  chat: ({ chat }) => {
    let last = chat.messages.length
    return () => {
      const fresh = chat.messages.slice(last)
      last = chat.messages.length
      return fresh
    }
  },
  title: ({ chat }) => turned(() => JSON.stringify(chat.title), () => [{ ...chat.title }]),
  entitySpawn: ({ state }) => told(moved(() => state.entities, 'new'), ([id, entity]) => ({ id, entity })),
  entityGone: ({ state }) => told(moved(() => state.entities, 'gone'), ([id, entity]) => ({ id, entity })),
  entityDead: ({ state }) => told(moved(() => new Map([...state.entities].filter(([, { dying }]) => dying)), 'new'), ([id, entity]) => ({ id, entity })),
  itemDrop: ({ state }) => {
    const fresh = moved(() => state.entities, 'new')
    return () => fresh().flatMap(([id, { item, position }]) => item ? [{ id, item, position }] : [])
  },
  itemPickup: ({ state }) => {
    // it goes with the packets that come next, often in the same tick
    const gone = moved(() => state.entities, 'gone')
    return () => gone().flatMap(([id, { item, takenBy }]) => takenBy === undefined ? [] : [{ id, item, by: takenBy }])
  },
  playerJoined: ({ players }) => told(moved(() => new Map(players.all.map(one => [one.uniqueId, one])), 'new'), ([, one]) => one),
  playerLeft: ({ players }) => told(moved(() => new Map(players.all.map(one => [one.uniqueId, one])), 'gone'), ([, one]) => one),
  windowOpen: ({ state }) => told(moved(() => windows(state.screen.window), 'new'), ([window]) => window),
  windowClose: ({ state }) => told(moved(() => windows(state.screen.window), 'gone'), ([window]) => window),
  weather: ({ world }) => turned(() => `${world.isRaining} ${world.isThundering}`, () => [{ raining: world.isRaining, thundering: world.isThundering }]),
  bossBar: ({ state }) => {
    let last = new Map(state.bosses)
    return () => {
      const before = last
      last = new Map(state.bosses)
      return [...last].filter(([id, bar]) => before.get(id) !== bar).map(([id, bar]) => ({ id, bar }))
    }
  },
  bossBarGone: ({ state }) => told(moved(() => state.bosses, 'gone'), ([id]) => ({ id }))
}

const windows = (window: Window | undefined): Map<Window, true> => new Map(window && [[window, true]])

/** The server says where a sound of a name is in eighths of a block. */
const EIGHTH = 8

export class Events {
  private readonly client: Client
  private readonly listeners = new Map<Name, { watch: Watch<unknown> | undefined, tell: Set<(event: never) => void> }>()
  /** What packets have said that leaves nothing in the state. */
  private readonly said: Array<() => void> = []

  constructor (client: Client) { this.client = client }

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

  /** Internal: a packet of which nothing stays in the state. */
  hears ({ name, params }: PacketIn): void {
    const later = <N extends Name> (event: N, make: () => ClientEvents[N]) => { if (this.listeners.has(event)) this.said.push(() => { this.tell(event, make()) }) }
    const changed = (position: Vec3 | undefined) => { if (position) later('blockChange', () => ({ position, block: this.client.world.blockAt(position) })) }
    if (name === 'play_sound') {
      const { name: sound, coordinates: { x, y, z }, volume, pitch } = params
      later('sound', () => ({ name: sound, position: { x: x / EIGHTH, y: y / EIGHTH, z: z / EIGHTH }, volume, pitch }))
    } else if (name === 'level_sound_event') later('sound', () => ({ name: String(params.sound_id), position: params.position, entityType: shortName(params.entity_type) }))
    else if (name === 'spawn_particle_effect') later('particle', () => ({ name: params.particle_name, position: params.position }))
    else if (name === 'update_block' || name === 'update_block_synced') changed(params.position ?? params.coordinates)
    else if (name === 'update_subchunk_blocks') for (const { position } of [...params.blocks, ...params.extra]) changed(position)
  }

  /** Internal: tells what the tick has changed. */
  notify (): void {
    for (const say of this.said.splice(0)) say()
    for (const [name, { watch }] of [...this.listeners]) for (const event of watch?.() ?? []) this.tell(name, event as ClientEvents[Name])
  }

  /** Internal: what a listener fails at does not stop the others. */
  tell<N extends Name> (name: N, event: ClientEvents[N]): void {
    for (const listener of [...this.listeners.get(name)?.tell ?? []] as Array<Listener<N>>) {
      try { listener(event) } catch (error) { this.client.problems.push(error as Error) }
    }
  }
}
