import type { Build, To } from './action.ts'
import { damageOf, tagsOf, withTags } from './result.ts'
import { GRINDSTONE } from './slots.ts'
import type { Item } from '../protocol/items.ts'
import { compounds, compoundsIn, int, numberIn } from '../protocol/nbt.ts'
import type { Draft } from '../state/draft.ts'

/** The enchantments that stay: binding and vanishing. */
const CURSES = new Set([27, 28])
const curses = (item: Item | undefined) => compoundsIn(item?.nbt?.value['ench']).filter(({ id }) => CURSES.has(numberIn(id) ?? -1))

/** Whether there is nothing to repair and nothing to take off: the grindstone shows no result. */
export function grindsNothing (draft: Draft): boolean {
  const { items } = draft.state.globals, input = draft.at(GRINDSTONE.input) ?? draft.at(GRINDSTONE.additional)
  return !input || (!items.durability(input.name) && !input.nbt?.value['ench'])
}

/** Takes the enchantments off the item, or repairs it with the second one. */
export const grind: Build<To> = (draft, { to }) => {
  const { version, items } = draft.state.globals
  const input = draft.need(GRINDSTONE.input), second = draft.at(GRINDSTONE.additional)
  const name = input.name === 'enchanted_book' ? 'book' : input.name
  const { ench: _, RepairCost: __, ...tags } = tagsOf(input, items, name)
  const max = items.durability(name)
  // what is left of both, and 5% more
  if (second && max) tags['Damage'] = int(Math.max(0, damageOf(input) + damageOf(second) - max - Math.floor(max * 5 / 100)))
  const kept = [...curses(input), ...curses(second)]
  const result = withTags({ name, metadata: input.metadata, count: 1 }, { ...tags, ...(kept.length && { ench: compounds(kept) }), ...(version.protocol >= 448 && { RepairCost: int(0) }) })
  draft.craft(version.actions.has('craft_grindstone_request') ? { type: 'craft_grindstone_request', recipe: nameOf(input, second, version.protocol), times: 1, cost: 0 } : { type: 'non_implemented' }, [result])
    .consume(GRINDSTONE.input)
  if (second) draft.consume(GRINDSTONE.additional)
  draft.output(to)
}

/**
 * What the request calls the craft: the request that has put an item in when that was the last one, or the item's
 * stack id. It is the first item's, and from 1.17.40 until 1.20.0 the second one's.
 */
function nameOf (input: Item, second: Item | undefined, protocol: number): number {
  const [item, other] = second && protocol < 589 ? [second, input] : [input, second]
  const by = item.stackId < 0 ? item.stackId : item.request
  return by !== undefined && by < (other?.request ?? 0) ? by : item.stackId
}
