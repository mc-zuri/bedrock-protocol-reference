import { FURNACE, furnaceInput } from '../actions/slots.ts'
import { ActionError } from '../errors.ts'
import { FurnaceProperty } from '../protocol/enums.ts'
import type { Item } from '../protocol/items.ts'
import type { Wait } from '../client/waiter.ts'
import { Screen } from './screen.ts'
import type { Match, Stack } from '../state/inventory.ts'

/** Time to spare, and how long a furnace is out before that is so for good: in ticks. */
const SPARE = 100, OUT = 20

/** A furnace, a blast furnace or a smoker. */
export class FurnaceScreen extends Screen {
  readonly slots = { input: furnaceInput(this.window.type), ...FURNACE }

  /** Puts an item in, and as much of the fuel as it takes, waits until all of it is done and takes that. Without `fuel` it uses what is there. */
  smelt ({ item, fuel, count = 1, ...limit }: Wait & { item: Match, fuel?: Match | undefined, count?: number }): Promise<Stack> {
    return this.inTurn(limit, async wait => {
      const all = this.done + count
      await this.putInput(item, count, wait)
      if (fuel) await this.stoke(fuel, count, wait)
      while (!await this.burnsUntil(all, { ...wait, ticks: wait.ticks ?? this.ticksEach * count + SPARE })) {
        if (!fuel) throw this.isOut(all)
        await this.stoke(fuel, all - this.done, wait)
      }
      return await this.takeOutput(count, wait)
    })
  }

  /** Only when it burns the server says how long a fuel lasts. What burns already may be another one: then what lacks is put in when it is out. */
  private async stoke (fuel: Match, count: number, wait: Wait): Promise<void> {
    const { burnTime } = this
    if (burnTime >= this.ticksEach * (count - this.progress)) return
    if (!this.fuel) await this.putFuel(fuel, 1, wait)
    if (burnTime) return
    const lasts = await this.client.until(() => this.window.data[FurnaceProperty.LitDuration], 'the furnace to burn: not every item can be smelted', wait)
    const lacks = Math.ceil((this.ticksEach * (count - this.progress) - this.burnTime) / lasts) - (this.fuel?.count ?? 0)
    if (lacks > 0) await this.putFuel(fuel, lacks, wait)
  }

  // By hand

  get input (): Item | undefined { return this.at(this.slots.input) }
  putInput (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, this.slots.input, count, limit) }
  takeInput (count?: number, limit?: Wait): Promise<Stack> { return this.take(this.slots.input, count, limit) }
  get fuel (): Item | undefined { return this.at(FURNACE.fuel) }
  putFuel (match: Match, count?: number, limit?: Wait): Promise<number> { return this.put(match, FURNACE.fuel, count, limit) }
  takeFuel (count?: number, limit?: Wait): Promise<Stack> { return this.take(FURNACE.fuel, count, limit) }
  get output (): Item | undefined { return this.at(FURNACE.output) }
  takeOutput (count?: number, limit?: Wait): Promise<Stack> { return this.take(FURNACE.output, count, limit) }
  /** The ticks that the fire still burns, without the fuel in the slot. */
  get burnTime (): number { return this.window.data[FurnaceProperty.LitTime] ?? 0 }
  /** How much of the next item is done, from 0 to 1. */
  get progress (): number { return (this.window.data[FurnaceProperty.TickCount] ?? 0) / this.ticksEach }
  /** The ticks for one item. */
  get ticksEach (): number { return this.window.type === 'furnace' ? 200 : 100 }

  /** Waits until so many are done; an error when the fuel does not last. */
  async waitForOutput (count = 1, limit?: Wait): Promise<void> { if (!await this.burnsUntil(count, limit)) throw this.isOut(count) }

  private get done (): number { return this.output?.count ?? 0 }
  private isOut (count: number): ActionError { return new ActionError('not_possible', `The furnace is out: ${this.done} of ${count} are done`) }

  /** Whether so many are done, or the fire is out before that. */
  private async burnsUntil (count: number, limit?: Wait): Promise<boolean> {
    let out = 0
    await this.client.until(() => {
      out = this.burnTime || this.fuel ? 0 : out + 1
      return this.done >= count || out > OUT
    }, 'the furnace', limit)
    return this.done >= count
  }
}
