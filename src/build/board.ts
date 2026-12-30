// What players tell each other who build the same: which cell each one does, how far it is, and the scaffold of them all.
import type { Client } from '../client/client.ts'
import type { Item } from '../protocol/items.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { feetOf } from '../state/player.ts'

/** `building`: it does something for the building. `cleaning`: only scaffold is left for it to take away. `finished`: it finds nothing more to do. */
export type Phase = 'building' | 'cleaning' | 'finished'

interface Member { client: Client, /** The cells that it does, or has just done: the others see a block a little later. */ claims: string[], phase: Phase, /** It waits for the others. */ rests?: boolean, /** The chest that it uses. */ chest?: string | undefined }

/** So many of its last cells stay the player's own. */
const CLAIMS = 8
/** After so many steps for nothing the players are in each other's way: one puts there what another one takes away. */
const STEPS = 500

/** One for each building: `player.build(structure, { at, board })` for each player that has a part in it. */
export class Board {
  /** What the players have put there for their ways, or to build on: it goes away in the end. */
  readonly scaffold = new Map<string, Vec3>()
  /** Grows with each thing that is done. */
  done = 0
  private steps = 0
  private least = [Infinity, Infinity] as const
  private readonly members = new Map<object, Member>()

  join (who: object, client: Client): void { this.members.set(who, { client, claims: [], phase: 'building' }) }
  leave (who: object): void { this.members.delete(who) }
  get size (): number { return this.members.size }
  /** The number of a player among them, from 0. */
  indexOf (who: object): number { return [...this.members.keys()].indexOf(who) }

  private others (who: object): Member[] { return [...this.members].filter(([one]) => one !== who).map(([, member]) => member) }

  claim (who: object, key: string): void {
    const { claims } = this.members.get(who)!
    if (claims[0] !== key) claims.splice(0, claims.length, key, ...claims.filter(one => one !== key).slice(0, CLAIMS - 1))
  }

  /** The player waits for the others. After it they have seen what it did last, and may need its cells. */
  async rest (who: object, wait: () => Promise<void>): Promise<void> {
    const member = this.members.get(who)!
    member.rests = true
    try { await wait() } finally { member.rests = false }
    member.claims.length = 0
  }

  /** Each step of a player tells how many cells are open, and how much scaffold stands. False when that has led nowhere for long; who waits while another one works does not count. */
  goesOn (who: object, open: number, scaffold: number): boolean {
    const [cells, blocks] = this.least
    if (open < cells || (open === cells && scaffold < blocks)) [this.least, this.steps] = [[open, scaffold], 0]
    else if (this.others(who).every(({ rests }) => rests)) this.steps++
    return this.steps < STEPS
  }

  isTaken (who: object, key: string): boolean { return this.others(who).some(({ claims }) => claims.includes(key)) }

  enter (who: object, phase: Phase): void {
    const member = this.members.get(who)!
    member.phase = phase
    if (phase === 'finished') member.claims.length = 0
  }

  /** Whether all others are so far too. */
  isEach (who: object, ...phases: Phase[]): boolean { return this.others(who).every(({ phase }) => phases.includes(phase)) }

  /** One player at a time opens a chest: false while it is another one's. */
  open (who: object, chest: string): boolean {
    if (this.others(who).some(member => member.chest === chest)) return false
    this.members.get(who)!.chest = chest
    return true
  }

  close (who: object): void { this.members.get(who)!.chest = undefined }

  /** Another player is there: in the cell, or for `under` over it. */
  isOccupied (who: object, { x, y, z }: Vec3, under = false): boolean {
    return this.others(who).some(({ client: { state: { player } } }) => {
      const feet = feetOf(player), apart = under ? 1 : 0.31
      return feet.x + apart > x && feet.x - apart < x + 1 && feet.z + apart > z && feet.z - apart < z + 1 && (under ? feet.y >= y + 0.5 : feet.y + 1.8 > y && feet.y < y + 1 - 1e-3)
    })
  }

  /** The others, and where they are. */
  cellsOf (who: object): Array<{ client: Client, cell: Vec3 }> { return this.others(who).map(({ client }) => { const { x, y, z } = feetOf(client.state.player); return { client, cell: { x: Math.floor(x), y: Math.floor(y + 0.01), z: Math.floor(z) } } }) }

  /** How many of an item all of them have. */
  count (test: (item: Item) => boolean): number { return [...this.members.values()].reduce((sum, { client: { inventory } }) => sum + inventory.count(test), 0) }
}
