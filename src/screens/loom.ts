import { LOOM } from '../actions/slots.ts'
import type { BannerPattern } from '../protocol/enums.ts'
import type { Wait } from '../client/waiter.ts'
import type { Item } from '../protocol/items.ts'
import { Screen } from './screen.ts'
import type { Match, Stack } from '../state/inventory.ts'

export class LoomScreen extends Screen {
  readonly slots = LOOM

  /** Adds a pattern to a banner. `pattern` is its code, such as "bo" for a border; some need a banner pattern item. */
  weave ({ banner, dye, pattern, material, ...limit }: Wait & { banner: Match, dye: Match, pattern: BannerPattern, material?: Match | undefined }): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      await this.putInput(banner, 1, wait)
      await this.putDye(dye, 1, wait)
      if (material) await this.putMaterial(material, 1, wait)
      return await this.takeResult({ pattern, ...wait })
    })
  }

  // By hand

  /** The banner. */
  get input (): Item | undefined { return this.at(LOOM.input) }
  putInput (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, LOOM.input, count, limit) }
  takeInput (count?: number, limit?: Wait): Promise<Stack> { return this.take(LOOM.input, count, limit) }
  get dye (): Item | undefined { return this.at(LOOM.dye) }
  putDye (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, LOOM.dye, count, limit) }
  takeDye (count?: number, limit?: Wait): Promise<Stack> { return this.take(LOOM.dye, count, limit) }
  /** A banner pattern item, which some patterns need. */
  get material (): Item | undefined { return this.at(LOOM.material) }
  putMaterial (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, LOOM.material, count, limit) }
  takeMaterial (count?: number, limit?: Wait): Promise<Stack> { return this.take(LOOM.material, count, limit) }
  /** Takes the banner with a pattern more. */
  takeResult ({ pattern, ...limit }: Wait & { pattern: BannerPattern }): Promise<Stack> { return this.inTurn(limit, wait => this.toEmpty(to => this.act('applyPattern', { pattern, to }, wait))) }
}
