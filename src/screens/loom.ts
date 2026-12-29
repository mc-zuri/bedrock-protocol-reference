import { LOOM } from '../actions/slots.ts'
import type { BannerPattern } from '../protocol/enums.ts'
import type { Wait } from '../client/waiter.ts'
import { Screen } from './screen.ts'
import type { Match, Stack } from '../state/inventory.ts'

export class LoomScreen extends Screen {
  readonly slots = LOOM

  /** Adds a pattern to a banner. `pattern` is its code, such as "bo" for a border; some need a banner pattern item. */
  weave ({ banner, dye, pattern, material, ...limit }: Wait & { banner: Match, dye: Match, pattern: BannerPattern, material?: Match | undefined }): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      await this.put(banner, LOOM.input, 1, wait)
      await this.put(dye, LOOM.dye, 1, wait)
      if (material) await this.put(material, LOOM.material, 1, wait)
      return await this.toEmpty(to => this.act('applyPattern', { pattern, to }, wait))
    })
  }
}
