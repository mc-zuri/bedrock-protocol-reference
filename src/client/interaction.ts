// What the player does with the hand.
import { isDeepStrictEqual } from 'node:util'
import type { Client } from './client.ts'
import { add, directionOf, middleOf } from './look.ts'
import { SwingSource, swingArm } from '../protocol/codecs/animate.ts'
import { lookAtEntity, lookAway } from '../protocol/codecs/interact.ts'
import { clickAir, clickBlock, clickEntity, releaseItem } from '../protocol/codecs/inventory_transaction.ts'
import type { Item } from '../protocol/items.ts'
import { selectSlot } from '../protocol/codecs/mob_equipment.ts'
import { interactBlock, startItemUseOn, stopItemUseOn } from '../protocol/codecs/player_action.ts'
import { BlockFace, Enchantment, type HotbarSlot } from '../protocol/enums.ts'
import { enchantmentIn } from '../protocol/nbt.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { sameItem } from '../state/draft.ts'
import { inHand, startUse } from '../state/using.ts'

/** The ticks after which a trident is ready to be thrown. */
const CHARGED = 10n

export class Interaction {
  private readonly client: Client
  /** What the server has been told of the hand. */
  private held: { slot: HotbarSlot, item: Item | undefined } = { slot: 0, item: undefined }

  /** The last tick in which the server had yet to answer a click. */
  private told: bigint | undefined

  constructor (client: Client) { this.client = client }

  /** Looks at a point by updating camera/look state (sent on the next tick's input, never mid-tick). */
  lookAt (point: Vec3): void { this.client.input.lookAt(point) }

  /** Uses the item in the hand on a block, matching the vanilla press/swing/use/release sequence. */
  clickBlock (position: Vec3, face: BlockFace = BlockFace.Up, source: SwingSource = SwingSource.Interact): void {
    const { client } = this, at = middleOf(face), front = add(position, directionOf(face))
    this.lookAt(add(position, at))
    const start = startItemUseOn(client.state, { position, result: front, face })
    if (start) client.send('player_action', start)
    client.send('animate', swingArm(client.state.player.entityId, source))
    // the server does not take a click that names another block
    client.send('inventory_transaction', clickBlock(client.state, { position, face, at, block: client.world.runtimeIdAt(position) ?? 0 }))
    const stop = stopItemUseOn(client.state, { position: front })
    if (stop) client.send('player_action', stop)
    const action = interactBlock(client.state, { position, face })
    if (action) client.send('player_action', action)
  }

  clickEntity (entityId: bigint): void {
    const { client } = this, target = client.state.entities.get(entityId)
    if (target) this.lookAt(target.position)
    client.send('interact', lookAtEntity(entityId))
    client.send('inventory_transaction', clickEntity(client.state, entityId))
  }

  /** Hits an entity with what is in the hand. */
  attack (entityId: bigint): void {
    const { client } = this
    client.send('animate', swingArm(client.state.player.entityId, SwingSource.Attack))
    client.send('inventory_transaction', clickEntity(client.state, entityId, 'attack'))
  }

  /** Uses the item in the hand in the air: it wears armor, for example. A use that lasts, such as eating, starts with the next input. */
  useItem (): void {
    const { client, client: { state, state: { player } } } = this
    if (inHand(state)?.name === 'firework_rocket' && player.flags.gliding) {
      player.rocket = true
      client.send('animate', swingArm(player.entityId, SwingSource.UseItem))
    }
    client.send('inventory_transaction', clickAir(state))
    startUse(state)
  }

  /** Lets the item go that is in use: a bow shoots, and who eats stops. */
  releaseItem (): void {
    const { client: { state, state: { player } } } = this, { using } = player
    if (using?.item.name === 'trident' && player.tick - using.since >= CHARGED) player.riptide = enchantmentIn(inHand(state)?.nbt, Enchantment.Riptide)
    this.client.send('inventory_transaction', releaseItem(state))
    player.using = undefined
  }

  /** Takes a hotbar slot into the hand. */
  select (slot: HotbarSlot): void {
    this.client.state.player.selected = slot
    this.hold()
  }

  /** Internal: says what is in the hand when it has changed: another slot, or another item in it. */
  hold (): void {
    const { client, client: { state }, held } = this, { selected: slot, tick } = state.player, item = inHand(state)
    // the server has to say first what a click on a screen has done
    if (client.stacks.isOpen({ container: 'hotbar', slot })) { this.told = tick; return }
    // and until 1.19.0 the client says it an input later
    if (this.told === undefined || state.globals.version.protocol >= 534) this.told = undefined
    else if (tick <= this.told + 1n) return
    if (slot === held.slot && isDeepStrictEqual(item, held.item)) return
    const { item: before } = held
    this.held = { slot, item }
    // a stack that only grows or shrinks does not change what the player points at
    if (!(item && before && sameItem(item, before))) client.send('interact', lookAway())
    client.send('mob_equipment', selectSlot(state, slot))
  }
}
