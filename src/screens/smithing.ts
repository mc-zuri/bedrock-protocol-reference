import { SMITHING } from '../actions/slots.ts'
import type { Wait } from '../client/waiter.ts'
import type { Item } from '../protocol/items.ts'
import { Screen } from './screen.ts'
import type { Match, Stack } from '../state/inventory.ts'

export class SmithingScreen extends Screen {
  readonly slots = SMITHING

  /** Upgrades an item, or trims armor. The template is needed from 1.20. */
  smith ({ item, material, template, ...limit }: Wait & { item: Match, material: Match, template?: Match | undefined }): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      if (template) await this.putTemplate(template, 1, wait)
      await this.putInput(item, 1, wait)
      await this.putMaterial(material, 1, wait)
      return await this.takeResult(wait)
    })
  }

  // By hand

  /** The smithing template, from 1.20. */
  get template (): Item | undefined { return this.at(SMITHING.template) }
  putTemplate (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, SMITHING.template, count, limit) }
  takeTemplate (count?: number, limit?: Wait): Promise<Stack> { return this.take(SMITHING.template, count, limit) }
  /** The tool or the armor. */
  get input (): Item | undefined { return this.at(SMITHING.input) }
  putInput (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, SMITHING.input, count, limit) }
  takeInput (count?: number, limit?: Wait): Promise<Stack> { return this.take(SMITHING.input, count, limit) }
  get material (): Item | undefined { return this.at(SMITHING.material) }
  putMaterial (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, SMITHING.material, count, limit) }
  takeMaterial (count?: number, limit?: Wait): Promise<Stack> { return this.take(SMITHING.material, count, limit) }
  /** Takes what the table makes of what is in it. */
  takeResult (limit: Wait = {}): Promise<Stack> { return this.inTurn(limit, wait => this.toEmpty(to => this.act('smithItem', { to }, wait))) }
}
