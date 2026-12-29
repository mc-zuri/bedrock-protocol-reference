// How the player is: health, food, experience and air, by the names of the server's attributes.
import type { Client } from './client.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { feetOf, type ActiveEffect } from '../state/player.ts'

export class Status {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  private attribute (name: string): number | undefined { return this.client.state.player.attributes.get(`minecraft:${name}`) }
  private metadata (key: string): number | undefined {
    const value = this.client.state.player.metadata.get(key)
    return typeof value === 'number' ? value : undefined
  }

  /** Of the feet, as those of the entities. */
  get position (): Vec3 { return feetOf(this.client.state.player) }
  /** Up to 20; undefined until the server has said it, as all of these. */
  get health (): number | undefined { return this.attribute('health') }
  get absorption (): number | undefined { return this.attribute('absorption') }
  /** Up to 20. */
  get food (): number | undefined { return this.attribute('player.hunger') }
  get saturation (): number | undefined { return this.attribute('player.saturation') }
  get level (): number | undefined { return this.attribute('player.level') }
  /** How much of the next level there is, from 0 to 1. */
  get experience (): number | undefined { return this.attribute('player.experience') }
  /** The ticks of air that are left under water: up to `maxAir`. */
  get air (): number | undefined { return this.metadata('air') }
  get maxAir (): number | undefined { return this.metadata('max_airdata_max_air') }
  get isDead (): boolean { return this.client.state.player.dead !== undefined }
  get isSleeping (): boolean { return this.client.state.player.bed !== undefined }
  /** By their numbers. */
  get effects (): ReadonlyMap<number, ActiveEffect> { return this.client.state.player.effects }
}
