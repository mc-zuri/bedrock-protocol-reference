// Opens and closes screens.
import { lentTo } from '../actions/slots.ts'
import type { Client } from './client.ts'
import { openInventory, openMount } from '../protocol/codecs/interact.ts'
import { SCREEN_AREA } from '../protocol/containers.ts'
import { BlockFace } from '../protocol/enums.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { screenOf, type ScreenKind, type ScreenOf } from '../screens/index.ts'
import { virtualClosed } from '../protocol/codecs/virtual_container_close.ts'
import { leaveWindow } from './leaving.ts'
import type { Window } from '../state/screen.ts'
import { blockKey } from '../state/world.ts'
import { ActionError, TimeoutError } from '../errors.ts'
import type { Wait } from './waiter.ts'

/** A click gets on it. */
const RIDDEN = /^(horse|donkey|mule|skeleton_horse|zombie_horse|llama|trader_llama|camel|camel_husk|chest_boat)$/

export class Screens {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  /** Opens the player's own screen. */
  openInventory (wait?: Wait): Promise<ScreenOf<'inventory'>> { return this.client.internals.turns.take(turn => this.showInventory(turn), wait) }

  /** Opens it at once, for who has the turn. */
  showInventory (wait: Wait): Promise<ScreenOf<'inventory'>> {
    return this.show('inventory', () => this.client.send('interact', openInventory(this.client.state)), 'the inventory', wait)
  }

  /** Clicks a block that has a screen. */
  openBlock<Kind extends ScreenKind> (position: Vec3, kind: Kind, { face = BlockFace.Up, ...limit }: Wait & { face?: BlockFace } = {}): Promise<ScreenOf<Kind>> {
    const { client } = this, { internals: { interaction }, world, limits } = client
    return client.internals.turns.take(wait => this.show(kind, async () => {
      const block = world.runtimeIdAt(position)
      interaction.clickBlock(position, face)
      // The server answers a click that names the wrong block with the right one: then it is clicked again.
      try {
        await client.until(() => this.window || world.runtimeIdAt(position) !== block, 'an answer to the click', { ...wait, ticks: limits.click })
      } catch (error) {
        if (!(error instanceof TimeoutError)) throw error
      }
      if (this.window) return
      await client.wait(limits.clickAgain, wait)
      if (!this.window) interaction.clickBlock(position, face)
    }, `the block at ${blockKey(position)}`, wait), limit)
  }

  /** Clicks an entity: a villager, a chest minecart, or what can be ridden, such as a tamed horse. That it does while the player sneaks, or sits on it. */
  openEntity<Kind extends ScreenKind> (entityId: bigint, kind: Kind, limit?: Wait): Promise<ScreenOf<Kind>> {
    return this.client.internals.turns.take(wait => this.show(kind, () => this.clickOn(entityId, wait), `the entity ${entityId}`, wait), limit)
  }

  private async clickOn (entityId: bigint, wait: Wait): Promise<void> {
    const { client, client: { state: { player, entities, input: { held } } } } = this
    if (player.riding?.entityId === entityId) client.send('interact', openMount(entityId))
    else if (!RIDDEN.test(entities.get(entityId)?.type ?? '') || player.flags.sneaking) client.internals.interaction.clickEntity(entityId)
    else {
      const { sneak } = held
      client.input.setKey('sneak', true)
      try {
        await client.until(() => player.flags.sneaking, 'the player to sneak', wait)
        client.internals.interaction.clickEntity(entityId)
        await client.until(() => this.window, `the entity ${entityId} to open`, wait)
      } finally { client.input.setKey('sneak', sneak) }
    }
  }

  /** Closes what is open, in its turn. */
  close (limit?: Wait): Promise<void> {
    const { client, client: { state: { screen } } } = this
    return client.internals.turns.take(async wait => {
      await this.leave(wait)
      if (!screen.virtual) return
      this.closeVirtual()
      await client.until(() => !screen.virtual, 'the virtual container to close', wait)
    }, limit)
  }

  /** Closes it at once, for who has the turn. */
  async leave (wait: Wait = {}): Promise<void> {
    const { client } = this, { window } = this
    if (!window) return
    for (const from of lentTo(window.type)) {
      if (this.window !== window) return
      if (client.inventory.at(from)) await client.stacks.act('putBack', { from }, wait)
    }
    leaveWindow(client, window)
    await client.until(() => this.window !== window, `${window.type} to close`, wait)
  }

  /** Closes the container of a script; also when the server asks for it. It is gone when the server says so. */
  closeVirtual (): void {
    const { client: { state: { screen: { virtual } } } } = this
    if (!virtual) throw new ActionError('not_possible', 'No virtual container is open')
    this.client.send('virtual_container_close', virtualClosed(virtual.session, virtual.asked))
    virtual.asked = false
  }

  private get window (): Window | undefined { return this.client.state.screen.window }

  private async show<Kind extends ScreenKind> (kind: Kind, click: () => void | Promise<void>, what: string, wait: Wait): Promise<ScreenOf<Kind>> {
    await this.leave(wait)
    await click()
    const window = await this.client.until(() => this.window, `${what} to open`, wait)
    if (SCREEN_AREA[window.type] === 'open') await this.client.until(() => window.filled, `the contents of ${what}`, wait)
    return screenOf(this.client, kind)
  }
}
