// Opens and closes screens.
import { lentTo } from '../actions/slots.ts'
import type { Client } from './client.ts'
import { openInventory } from '../protocol/codecs/interact.ts'
import { SCREEN_AREA } from '../protocol/containers.ts'
import { BlockFace } from '../protocol/enums.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { screenOf, type ScreenKind, type ScreenOf } from '../screens/index.ts'
import { virtualClosed } from '../protocol/codecs/virtual_container_close.ts'
import { containerClose } from '../protocol/codecs/container_close.ts'
import type { Window } from '../state/screen.ts'
import { blockKey } from '../state/world.ts'
import { TimeoutError } from './clock.ts'

export class Screens {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  /** The screen that is open, to work with; an error when it is another one. */
  open<Kind extends ScreenKind> (kind: Kind): ScreenOf<Kind> { return screenOf(this.client, kind) }

  /** Opens the player's own screen. */
  openInventory (): Promise<ScreenOf<'inventory'>> { return this.client.turns.take(() => this.showInventory()) }

  /** Internal: opens it at once, for who has the turn. */
  showInventory (): Promise<ScreenOf<'inventory'>> {
    return this.show('inventory', () => this.client.send('interact', openInventory(this.client.state)), 'the inventory')
  }

  /** Clicks a block that has a screen. */
  openBlock<Kind extends ScreenKind> (position: Vec3, kind: Kind, face: BlockFace = BlockFace.Up): Promise<ScreenOf<Kind>> {
    const { client } = this, { interaction, world, limits } = client
    return client.turns.take(() => this.show(kind, async () => {
      const block = world.runtimeIdAt(position)
      interaction.clickBlock(position, face)
      // The server answers a click that names the wrong block with the right one: then it is clicked again.
      try {
        await client.until(() => this.window || world.runtimeIdAt(position) !== block, 'an answer to the click', limits.click)
      } catch (error) {
        if (!(error instanceof TimeoutError)) throw error
      }
      if (this.window) return
      await client.wait(limits.clickAgain)
      if (!this.window) interaction.clickBlock(position, face)
    }, `the block at ${blockKey(position)}`))
  }

  /** Clicks an entity: a villager, a chest minecart, or a tamed horse that the player rides. */
  openEntity<Kind extends ScreenKind> (entityId: bigint, kind: Kind): Promise<ScreenOf<Kind>> {
    return this.client.turns.take(() => this.show(kind, () => this.client.interaction.clickEntity(entityId), `the entity ${entityId}`))
  }

  /** Closes the screen, in its turn. What the cursor and the slots of a workstation have goes back to the player, or on the ground if there is no room. */
  close (): Promise<void> { return this.client.turns.take(() => this.leave()) }

  /** Internal: closes it at once, for who has the turn. */
  async leave (): Promise<void> {
    const { client } = this, { window } = this
    if (!window) return
    for (const from of lentTo(window.type)) {
      if (this.window !== window) return
      if (client.inventory.at(from)) await client.stacks.act('putBack', { from })
    }
    client.send('container_close', containerClose(window))
    await client.until(() => this.window !== window, `${window.type} to close`)
  }

  /** Closes the container of a script; also when the server asks for it. It is gone when the server says so. */
  closeVirtual (): void {
    const { client: { state: { screen: { virtual } } } } = this
    if (!virtual) throw new Error('No virtual container is open')
    this.client.send('virtual_container_close', virtualClosed(virtual.session, virtual.asked))
    virtual.asked = false
  }

  private get window (): Window | undefined { return this.client.state.screen.window }

  private async show<Kind extends ScreenKind> (kind: Kind, click: () => void | Promise<void>, what: string): Promise<ScreenOf<Kind>> {
    await this.leave()
    await click()
    const window = await this.client.until(() => this.window, `${what} to open`)
    if (SCREEN_AREA[window.type] === 'open') await this.client.until(() => window.filled, `the contents of ${what}`)
    return this.open(kind)
  }
}
