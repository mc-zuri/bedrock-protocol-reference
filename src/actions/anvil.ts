import type { Build, To } from './action.ts'
import { int, numberIn } from '../protocol/nbt.ts'
import type { Item, ItemLike } from '../protocol/items.ts'
import { customName, damageOf, tagsOf, withTags } from './result.ts'
import { ANVIL } from './slots.ts'
import type { Draft } from '../state/draft.ts'

/** How many of the material in the anvil its result takes: an ingot repairs a quarter of the item, a book or a second item is used up. */
export function materialsUsed (draft: Draft): number {
  const input = draft.need(ANVIL.input), material = draft.at(ANVIL.material), { items } = draft.state.globals
  if (!material) return 0
  const max = items.durability(input.name)
  if (material.name === input.name || material.name === 'enchanted_book' || !max) return 1
  return Math.max(1, Math.min(material.count, Math.ceil(damageOf(input) / Math.floor(max / 4))))
}

/** A material does nothing to an item that does not wear out, nor to one that is whole: the anvil shows no result, also with a new name. */
export function changesNothing (draft: Draft): boolean {
  const input = draft.at(ANVIL.input), material = draft.at(ANVIL.material)
  return !input || (material !== undefined && damageOf(input) === 0 && material.name !== 'enchanted_book' && !material.nbt?.value['ench'])
}

/** How many levels it costs, as far as the client can say without the enchantments of a book. */
export function levelsFor (draft: Draft, renamed: boolean): number | undefined {
  const input = draft.need(ANVIL.input), material = draft.at(ANVIL.material), before = (item: Item | undefined) => numberIn(item?.nbt?.value['RepairCost']) ?? 0
  if (material?.nbt?.value['ench']) return undefined
  return before(input) + before(material) + Number(renamed) + (!material ? 0 : material.name === input.name ? 2 : materialsUsed(draft))
}

/** What the client expects of the anvil; the server says the exact damage and the name. */
function worked (draft: Draft, count: number): ItemLike {
  const input = draft.need(ANVIL.input), material = draft.at(ANVIL.material), { items } = draft.state.globals
  const cost = (item: Item) => numberIn(item.nbt?.value['RepairCost']) ?? 0, max = items.durability(input.name) ?? 0
  if (!count || !material) return withTags(input, { ...tagsOf(input, items), RepairCost: int(cost(input)) })
  const added = material.name === input.name ? max - damageOf(material) + Math.floor(max * 12 / 100) : material.name === 'enchanted_book' ? 0 : Math.floor(max / 4) * count
  return withTags(input, { ...tagsOf(input, items), ...(max && { Damage: int(Math.max(0, damageOf(input) - added)) }), RepairCost: int(Math.max(cost(input), cost(material)) * 2 + 1) })
}

/** Takes the item in the anvil, repaired or combined with `count` of the material, and with a new name. */
export const combineInAnvil: Build<To & { count?: number, name?: string | undefined }> = (draft, { count = 0, name, to }) => {
  const input = draft.need(ANVIL.input)
  const { items, version } = draft.state.globals
  // before 1.19.50 the client always says the name, changed or not
  const text = name ?? (version.protocol < 560 ? customName(input) ?? items.displayName(input.name) : undefined)
  if (text !== undefined) { draft.names.push(text); draft.cause = 'anvil_text' }
  draft.craft({ type: 'optional', recipe: 0, name: 0 }, [worked(draft, count)], 1, 0) // the server's answer has the new name
  if (count) draft.consume(ANVIL.material, count)
  draft.consume(ANVIL.input, input.count).output(to)
}
