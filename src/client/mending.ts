// Repairs elytras with Mending: each is worn while experience comes, from bottles or from a farm.
import { ActionError, isFailure } from '../errors.ts'
import type { Client } from './client.ts'
import type { Gear } from './gear.ts'
import type { Wait } from './waiter.ts'
import { Enchantment } from '../protocol/enums.ts'
import type { Item } from '../protocol/items.ts'
import { enchantmentIn, numberIn } from '../protocol/nbt.ts'
import type { Vec3 } from '../protocol/packets.ts'

export interface MendOptions extends Wait {
  /** A chest with bottles o' enchanting, within reach. */
  chest?: Vec3 | undefined
  /** Without bottles it waits for the experience of a farm that the player stands in. Default: false. */
  farm?: boolean | undefined
}
export interface MendResult { /** The durability that has come back. */ mended: number, /** So many elytras are still damaged. */ damaged: number }

const BOTTLE = 'experience_bottle'
const CHEST = { container: 'armor', slot: 1 } as const
/** What a bottle gives back on average: 7 points, each worth 2. */
const EACH = 14
/** So many ticks its experience takes to come. */
const COMES = 60
/** So many bottles may do nothing: something else with Mending has got them. */
const MISSES = 3
/** So many ticks a farm may give nothing. */
const STALLS = 600

const damageOf = (item: Item | undefined): number => numberIn(item?.nbt?.value['Damage']) ?? 0
const mends = (item: Item): boolean => item.name === 'elytra' && damageOf(item) > 0 && enchantmentIn(item.nbt, Enchantment.Mending) > 0

export async function mendElytras (client: Client, gear: Gear, { chest, farm = false, ...wait }: MendOptions): Promise<MendResult> {
  const { inventory, input, internals: { interaction, screens } } = client
  const worn = () => inventory.at(CHEST), open = () => [worn(), ...inventory.items(mends).map(({ item }) => item)].filter(item => item !== undefined && mends(item)) as Item[]
  const total = () => open().reduce((sum, item) => sum + damageOf(item), 0), before = total()
  if (!before) return { mended: 0, damaged: 0 }

  const bottles = () => inventory.count(BOTTLE)
  /** Whether it has bottles, now or out of the chest: so many as are likely enough. */
  const hasBottles = async (): Promise<boolean> => {
    if (!chest || bottles()) return bottles() > 0
    const screen = await client.openBlock(chest, 'container', wait)
    try {
      const there = screen.items(BOTTLE).reduce((sum, { item }) => sum + item.count, 0), count = Math.min(there, 64, Math.ceil(total() / EACH))
      if (count) await screen.withdraw(BOTTLE, count, wait)
      return count > 0
    } finally { await screens.leave() }
  }
  if (!await hasBottles() && !farm) throw new ActionError('not_possible', 'There are no bottles o\' enchanting')

  /** Waits until what is worn is better than it was: false when it does not get so. */
  const better = async (than: number, ticks: number): Promise<boolean> => {
    try {
      await client.until(() => damageOf(worn()) < than, 'the experience', { ...wait, ticks })
      return true
    } catch (error) {
      if (!isFailure(error)) throw error
      return false
    }
  }
  const mendWorn = async (): Promise<boolean> => {
    for (let misses = 0; misses < MISSES;) {
      const damage = damageOf(worn())
      if (!damage) return true
      if (await hasBottles()) {
        await gear.wear(BOTTLE, 'mainhand', wait)
        const { x, y, z } = client.player.position
        input.lookAt({ x, y, z })
        await client.wait(1, wait)
        interaction.useItem()
        misses = await better(damage, COMES) ? 0 : misses + 1
      } else if (!farm || !await better(damage, STALLS)) return false
    }
    return false
  }
  for (let goesOn = true; goesOn && open().length;) {
    const on = worn()
    if (!on || !mends(on)) await gear.wear(mends, 'chest', wait)
    goesOn = await mendWorn()
  }
  return { mended: before - total(), damaged: open().length }
}
