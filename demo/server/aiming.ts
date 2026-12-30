// What the crosshair is on, and how far the block there is broken: the page draws its outline and the cracks.
import { liquidLookedAt, lookedAt, outlineOf, USED_ON_WATER, type Hit } from '../../src/client/crosshair.ts'
import { speedAt } from '../../src/client/systems/mine.ts'
import type { Client } from '../../src/index.ts'
import { blockKey, blockName, runtimeIdAt } from '../../src/state/world.ts'
import { inHand } from '../../src/state/using.ts'
import type { Aim } from '../shared/messages.ts'
import type { Tell } from './feed.ts'
import { title } from './items.ts'

const TICKS = 20

export class Aiming {
  private readonly client: Client
  private readonly tell: Tell
  private told = ''
  /** The block that is being broken, and how much of it. */
  private digs = { key: '', broken: 0 }

  constructor (client: Client, tell: Tell) {
    this.client = client
    this.tell = tell
  }

  /** The page gets it again. */
  forget (): void { this.told = '' }

  tick (): void {
    const aim = this.aim(), text = JSON.stringify(aim)
    if (text === this.told) return
    this.told = text
    this.tell('aim', aim)
  }

  private aim (): Aim | null {
    const { client: { state } } = this, { block, entityId } = lookedAt(state), item = inHand(state), liquid = item && USED_ON_WATER.test(item.name) ? liquidLookedAt(state) : undefined
    if (liquid) return { label: this.nameAt(liquid) }
    if (block) return this.block(block)
    this.digs.key = ''
    const entity = entityId === undefined ? undefined : state.entities.get(entityId)
    return entity ? { label: title(entity.type) } : null
  }

  private nameAt ({ position }: Hit): string {
    const { world } = this.client.state
    return title(blockName(world, runtimeIdAt(world, position)!).replace('minecraft:', '').replace(/\[.*/, ''))
  }

  private block (hit: Hit): Aim {
    const { position } = hit
    const { client, client: { state: { world, input, player } }, digs } = this, id = runtimeIdAt(world, position)!, key = `${blockKey(position)} ${id}`
    const speed = player.gameMode === 'creative' ? Infinity : speedAt(client, position)
    if (!input.attack || digs.key !== key) Object.assign(digs, { key, broken: 0 })
    if (input.attack) digs.broken = Math.min(1, digs.broken + speed)
    return {
      label: this.nameAt(hit),
      block: { at: { ...position }, boxes: outlineOf(world, id).map(box => [...box]) },
      ...(digs.broken > 0 && { broken: digs.broken }),
      takes: speed > 0 ? speed >= 1 ? 0 : Math.ceil(1 / speed) / TICKS : null
    }
  }
}
