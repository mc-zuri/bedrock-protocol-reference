// The mouse buttons in the world: what they do with what the player looks at.
import { liquidLookedAt, lookedAt, USED_ON_WATER } from '../../src/client/crosshair.ts'
import type { Client } from '../../src/index.ts'
import { inHand, isDrink, isFood } from '../../src/state/using.ts'

/** Used in the air when a click on a block does nothing. */
const HELD = /^(bow|crossbow|trident|shield|spyglass|fishing_rod|goat_horn|brush)$/
/** So many ticks a block has to open its screen. */
const OPENS = 5

export class Hands {
  private readonly client: Client
  private uses = 0

  constructor (client: Client) { this.client = client }

  attack (pressed: boolean): void {
    const { client, client: { input, player, state } } = this, { entityId } = lookedAt(state)
    if (pressed && this.busy) return
    if (pressed && entityId !== undefined) client.player.attack(entityId)
    else if (!pressed || !player.isDead) input.attack(pressed)
  }

  async use (pressed: boolean): Promise<void> {
    const { client, client: { player, state } } = this, press = ++this.uses
    if (!pressed) { player.stopUsing(); return }
    if (this.busy) return
    const { block, entityId } = lookedAt(state), item = inHand(state), liquid = item && USED_ON_WATER.test(item.name) ? liquidLookedAt(state) : undefined
    const held = item?.blockId !== undefined
    if (liquid) { player.clickBlock(liquid.position, liquid.face); return }
    if (entityId !== undefined) { player.clickEntity(entityId); return }
    if (!block) { player.useItem({ held }); return }
    player.clickBlock(block.position, block.face, { held })
    if (!item || !(isFood(item) || isDrink(item) || HELD.test(item.name))) return
    await client.wait(OPENS)
    if (press === this.uses && !this.busy && inHand(state)?.name === item.name) player.useItem()
  }

  release (): void {
    this.client.input.attack(false)
    void this.use(false)
  }

  private get busy (): boolean { return this.client.player.isDead || this.client.state.screen.window !== undefined }
}
