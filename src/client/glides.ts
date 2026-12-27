// Where the client shows the entities: it moves them to where the server says in 3 ticks.
import type { Vec3 } from '../protocol/packets.ts'
import type { Entity } from '../state/state.ts'

const TICKS = 3

export class Glides {
  private readonly shown = new Map<bigint, { to: Vec3, at: Vec3, left: number }>()

  /** One tick of all of them. */
  step (entities: ReadonlyMap<bigint, Entity>): void {
    for (const id of this.shown.keys()) if (!entities.has(id)) this.shown.delete(id)
    for (const [id, { position, start = position }] of entities) {
      const known = this.shown.get(id) ?? { to: start, at: start, left: 0 }
      const left = known.to === position ? known.left : TICKS, { at } = known
      const go = (axis: 'x' | 'y' | 'z') => left > 0 ? at[axis] + (position[axis] - at[axis]) / left : at[axis]
      this.shown.set(id, { to: position, at: { x: go('x'), y: go('y'), z: go('z') }, left: Math.max(0, left - 1) })
    }
  }

  readonly where = (id: bigint, { position }: Entity): Vec3 => this.shown.get(id)?.at ?? position
}
