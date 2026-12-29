import type { Wait } from '../client/waiter.ts'
import { ActionError } from '../errors.ts'
import type { Item } from '../protocol/items.ts'
import type { Match, Place, Stack } from '../state/inventory.ts'
import type { Equip } from '../state/screen.ts'
import { ContainerScreen } from './container.ts'

/** A horse, a donkey, a mule, a llama or a camel: what it wears, and its chest when it carries one. */
export class HorseScreen extends ContainerScreen {
  get saddle (): Item | undefined { return this.worn('saddle') }
  /** Also the carpet of a llama. */
  get armor (): Item | undefined { return this.worn('armor') }
  get hasChest (): boolean { return this.places().length > 0 }

  putSaddle (limit?: Wait): Promise<number> { return this.put('saddle', this.place('saddle'), 1, limit) }
  takeSaddle (limit?: Wait): Promise<Stack> { return this.take(this.place('saddle'), 1, limit) }
  putArmor (match: Match, limit?: Wait): Promise<number> { return this.put(match, this.place('armor'), 1, limit) }
  takeArmor (limit?: Wait): Promise<Stack> { return this.take(this.place('armor'), 1, limit) }

  /** Where it wears something: each kind has other slots. */
  private find (what: Equip): Place | undefined {
    const slot = this.window.equips!.indexOf(what)
    return slot < 0 ? undefined : { container: 'horse_equip', slot }
  }

  private worn (what: Equip): Item | undefined { const place = this.find(what); return place && this.at(place) }
  private place (what: Equip): Place {
    const place = this.find(what)
    if (!place) throw new ActionError('not_possible', `It wears no ${what}`)
    return place
  }
}
