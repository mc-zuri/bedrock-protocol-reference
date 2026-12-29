// The players that are online, also those that are too far away to be entities.
import type { Client } from './client.ts'

export interface OnlinePlayer {
  uniqueId: bigint
  name: string
  xuid: string
  /** The runtime id, where the player is near. */
  entityId?: bigint
}

export class Players {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  get all (): OnlinePlayer[] {
    const { listed, entities, player } = this.client.state, near = new Map([...entities].map(([id, { uniqueId }]) => [uniqueId, id])).set(player.uniqueId, player.entityId)
    return [...listed].map(([uniqueId, { name, xuid }]) => {
      const entityId = near.get(uniqueId)
      return { uniqueId, name, xuid, ...(entityId !== undefined && { entityId }) }
    })
  }

  named (name: string): OnlinePlayer | undefined { return this.all.find(player => player.name === name) }
}
