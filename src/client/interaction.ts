// What the player does with the hand.
import type { Client } from './client.ts'
import { add, middleOf, rotationTo } from './look.ts'
import { sendInput } from './systems/input.ts'
import { lookAtEntity } from '../protocol/codecs/interact.ts'
import { clickAir, clickBlock, clickEntity } from '../protocol/codecs/inventory_transaction.ts'
import { selectSlot } from '../protocol/codecs/mob_equipment.ts'
import { interactBlock } from '../protocol/codecs/player_action.ts'
import { BlockFace, type HotbarSlot } from '../protocol/enums.ts'
import type { Vec3 } from '../protocol/packets.ts'

export class Interaction {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  /** Looks at a point: the server hears of it before what is sent next. */
  lookAt (point: Vec3): void {
    const { player } = this.client.state
    player.rotation = rotationTo(player.position, point)
    sendInput(this.client)
  }

  /** Uses the item in the hand on a block. */
  clickBlock (position: Vec3, face: BlockFace = BlockFace.Up): void {
    const { client } = this, at = middleOf(face)
    this.lookAt(add(position, at))
    // the server does not take a click that names another block
    client.send('inventory_transaction', clickBlock(client.state, { position, face, at, block: client.world.runtimeIdAt(position) ?? 0 }))
    const action = interactBlock(client.state, { position, face })
    if (action) client.send('player_action', action)
  }

  clickEntity (entityId: bigint): void {
    const { client } = this, target = client.state.entities.get(entityId)
    if (target) this.lookAt(target.position)
    client.send('interact', lookAtEntity(entityId))
    client.send('inventory_transaction', clickEntity(client.state, entityId))
  }

  /** Uses the item in the hand in the air: it wears armor, for example. */
  useItem (): void { this.client.send('inventory_transaction', clickAir(this.client.state)) }

  /** Takes a hotbar slot into the hand. */
  select (slot: HotbarSlot): void {
    const { client } = this
    client.send('mob_equipment', selectSlot(client.state, slot))
    client.state.player.selected = slot
  }
}
