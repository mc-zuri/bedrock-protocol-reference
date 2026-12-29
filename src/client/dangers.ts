// What `goto` keeps away from: mobs that attack, each by its kind, and creepers that are about to blow up.
import type { Cell } from 'mineflayer-pathfinder'
import type { Client } from './client.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { Entity } from '../state/state.ts'

/** From where on a mob is kept away from, in blocks, and how much longer a way may be for not going through the middle of that. */
interface Kind { far: number, cost: number }

const FIGHTER: Kind = { far: 5, cost: 40 }, SHOOTER: Kind = { far: 10, cost: 15 }, CREEPER: Kind = { far: 7, cost: 60 }
const KINDS: ReadonlyArray<[RegExp, Kind]> = [
  [/^creeper$/, CREEPER],
  [/^(warden|ravager|wither)$/, { far: 12, cost: 80 }],
  [/^(skeleton|stray|bogged|parched|pillager|blaze|witch|ghast|breeze|guardian|elder_guardian|shulker|evocation_illager)$/, SHOOTER],
  [/^(zombie|zombie_villager(_v2)?|husk|drowned|spider|cave_spider|vindicator|piglin_brute|silverfish|endermite|slime|magma_cube|hoglin|zoglin|wither_skeleton|vex|phantom|creaking)$/, FIGHTER]
]
/** They attack only when they are angry. */
const TOUCHY = /^(enderman|piglin|zombie_pigman|wolf|bee|iron_golem|polar_bear|llama|trader_llama|panda|dolphin)$/
/** A mob that has gone so far since the search is somewhere else. */
const MOVED = 2
/** A creeper that is lit hurts up to 6 blocks away, and goes out when nobody is within 7. */
const BLAST = 8
const MARGIN = 4

interface Danger { id: bigint, at: Vec3, kind: Kind }

const isFlagged = ({ metadata }: Entity, name: string): boolean => (metadata.get('flags') as Record<string, unknown> | undefined)?.[name] === true
const between = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const middle = ({ x, y, z }: Cell): Vec3 => ({ x: x + 0.5, y, z: z + 0.5 })

function kindOf (entity: Entity): Kind | undefined {
  if (TOUCHY.test(entity.type)) return isFlagged(entity, 'angry') ? FIGHTER : undefined
  return KINDS.find(([name]) => name.test(entity.type))?.[1]
}

export class Dangers {
  private readonly client: Client
  /** As the last search saw them. */
  private seen: Danger[] = []

  constructor (client: Client) { this.client = client }

  private now (): Danger[] {
    return this.client.entities.near().flatMap(({ id, entity }) => { const kind = kindOf(entity); return kind ? [{ id, at: entity.position, kind }] : [] })
  }

  /** A search begins. */
  look (): void { this.seen = this.now() }

  /** What it costs more to be in a cell. */
  cost (cell: Cell): number {
    const at = middle(cell)
    return this.seen.reduce((sum, { at: mob, kind: { far, cost } }) => sum + cost * Math.max(0, 1 - between(at, mob) / far) ** 2, 0)
  }

  /** Whether the way is another one now: a mob has come near it, or has gone. */
  hasChanged (way: readonly Cell[]): boolean {
    const now = this.now(), isNear = ({ at, kind }: Danger) => way.some(cell => between(middle(cell), at) < kind.far)
    const goneFrom = (one: Danger, others: Danger[]) => { const other = others.find(({ id }) => id === one.id); return !other || between(one.at, other.at) >= MOVED }
    return now.some(one => goneFrom(one, this.seen) && isNear(one)) || this.seen.some(one => goneFrom(one, now) && isNear(one))
  }

  /** The creepers that blow up soon, near enough to hurt; who runs waits a bit further away. */
  blasts (runs: boolean): Vec3[] {
    return this.client.entities.near('creeper', runs ? BLAST + MARGIN : BLAST).filter(({ entity }) => isFlagged(entity, 'ignited')).map(({ entity }) => entity.position)
  }

  /** How far it is out of the reach of those blasts: 0 or less is out. */
  static within (blasts: readonly Vec3[], cell: Cell): number { return Math.max(...blasts.map(at => BLAST - between(middle(cell), at))) }
}
