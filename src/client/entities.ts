// The entities around the player.
import type { Client } from './client.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { feetOf } from '../state/player.ts'
import type { Entity } from '../state/state.ts'
import { blockOnRay, eyesOf } from './crosshair.ts'
import { subtract } from './look.ts'

export interface Near { id: bigint, entity: Entity, distance: number }

/** A type such as "cow", or a test. */
export type EntityMatch = string | ((entity: Entity, id: bigint) => boolean)

export class Entities {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  get (id: bigint): Entity | undefined { return this.client.state.entities.get(id) }

  /** Those that match and live, the nearest first: `near('cow', 10)`. The distance is from feet to feet. */
  near (match: EntityMatch = () => true, distance = Infinity): Near[] {
    const { entities, player } = this.client.state, feet = feetOf(player)
    const test = typeof match === 'function' ? match : ({ type }: Entity) => type === match || type === `minecraft:${match}`
    return [...entities]
      .filter(([id, entity]) => id !== player.entityId && !entity.dying && test(entity, id))
      .map(([id, entity]) => ({ id, entity, distance: length(subtract(entity.position, feet)) }))
      .filter(({ distance: far }) => far <= distance)
      .sort((a, b) => a.distance - b.distance)
  }

  nearest (match?: EntityMatch, distance?: number): Near | undefined { return this.near(match, distance)[0] }

  /** Whether no block is before the middle of an entity. */
  canSee (id: bigint): boolean {
    const { state } = this.client, entity = state.entities.get(id)
    if (!entity) return false
    const { position: { x, y, z }, metadata } = entity, eyes = eyesOf(state)
    const way = subtract({ x, y: y + Number(metadata.get('boundingbox_height') ?? 0) / 2, z }, eyes), far = length(way)
    return !far || !blockOnRay(state.world, eyes, { x: way.x / far, y: way.y / far, z: way.z / far }, undefined, far, Infinity)
  }
}

const length = ({ x, y, z }: Vec3): number => Math.hypot(x, y, z)
