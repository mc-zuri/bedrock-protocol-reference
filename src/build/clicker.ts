// How the player places what it builds: it looks at a point, clicks, and waits for the block.
import { TimeoutError } from '../errors.ts'
import type { Client } from '../client/client.ts'
import { eyesOf, lookedAt } from '../client/crosshair.ts'
import { add } from '../client/look.ts'
import type { Wait } from '../client/waiter.ts'
import { SwingSource } from '../protocol/codecs/animate.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { feetOf } from '../state/player.ts'
import { blockKey } from '../state/world.ts'
import type { Aim, Clicks } from './clicks.ts'

/** The ticks until the server knows where the player looks to: older ones take longer. */
const LOOKS = { old: 5, now: 2 }, AT_ONCE = 671
/** The ticks until the server knows that the player sneaks: a chest would open. */
const SNEAKS = 3
/** For the screen of a sign. */
const SIGN = 20

export class Clicker {
  private readonly client: Client
  private readonly clicks: Clicks

  constructor (client: Client, clicks: Clicks) {
    this.client = client
    this.clicks = clicks
  }

  /** Slowly, so that nobody falls. */
  async toMiddle (wait: Wait): Promise<void> {
    const { client, client: { input } } = this, from = feetOf(client.state.player), x = Math.floor(from.x), z = Math.floor(from.z), way = () => { const feet = feetOf(client.state.player); return { x: x + 0.5 - feet.x, z: z + 0.5 - feet.z } }
    input.setKey('sneak', true)
    try {
      for (let ticks = 0; ticks < 20 && Math.hypot(way().x, way().z) > 0.1; ticks++) {
        input.lookAt(add(eyesOf(client.state), { ...way(), y: 0 }))
        input.setKey('forward', true)
        await client.wait(1, wait)
      }
    } finally { input.clearKeys() }
    await client.wait(4, wait)
  }

  /** Looks at the point, waits until the server knows that, and clicks. Whether the cell has changed. */
  async click (cell: Vec3, aims: () => Aim | undefined, wait: Wait, { byHand = false, looks = false } = {}): Promise<boolean> {
    const { client, client: { state, input, world, internals: { interaction } } } = this, first = aims(), before = world.runtimeIdAt(cell)
    if (!first) return false
    const sneaks = !byHand && this.clicks.opens(first.on)
    try {
      if (sneaks) input.setKey('sneak', true)
      const moves = state.player.flags.sneaking !== sneaks
      if (moves) {
        await client.until(() => state.player.flags.sneaking === sneaks, `the player to ${sneaks ? 'sneak' : 'stand up'}`, wait)
        // its eyes are elsewhere then
        await client.wait(SNEAKS, wait)
      }
      const aim = moves ? aims() : first
      if (!aim) return false
      input.lookAt(aim.point)
      if (looks) await client.wait(state.globals.version.protocol < AT_ONCE ? LOOKS.old : LOOKS.now, wait)
      const { block } = lookedAt(state)
      if (!block || block.face !== aim.face || blockKey(block.position) !== blockKey(aim.on)) return false
      interaction.clickBlock(aim.on, aim.face, byHand ? {} : { source: SwingSource.Build })
      await client.until(() => world.runtimeIdAt(cell) !== before, `a block at ${blockKey(cell)}`, { ...wait, ticks: client.limits.click })
      return true
    } finally { if (sneaks) input.setKey('sneak', false) }
  }

  async write (text: string, wait: Wait): Promise<void> {
    const { client, client: { state: { screen } } } = this
    try { await client.until(() => screen.sign, 'the sign', { ...wait, ticks: SIGN }) } catch (error) { if (error instanceof TimeoutError) return; throw error }
    client.writing.sign(text)
  }
}
