import { ActionError } from '../errors.ts'
import type { EnchantOffer } from '../protocol/enums.ts'
import type { Build } from './action.ts'
import { tagsOf, withTags } from './result.ts'
import { ENCHANTING } from './slots.ts'
import { compounds, compoundsIn, short } from '../protocol/nbt.ts'

/** Takes the offer 0, 1 or 2, which costs one to three lapis lazuli. The item stays in the table. */
export const enchantItem: Build<{ offer: EnchantOffer }> = (draft, { offer }) => {
  const option = draft.state.screen.enchantOptions[offer]
  if (!option) throw new ActionError('not_possible', `The enchanting table has no offer ${offer}`)
  const input = draft.need(ENCHANTING.input)
  const { ench: before, ...tags } = tagsOf(input, draft.state.globals.items)
  const added = [option.held_enchants, option.self_enchants, option.equip_enchants].flat().map(({ id, level }) => ({ id: short(id), lvl: short(level) }))
  draft.craft({ type: 'craft_recipe', recipe: option.option_id, times: 1 },
    [withTags({ name: input.name === 'book' ? 'enchanted_book' : input.name, metadata: input.metadata, count: 1 }, { ...tags, ench: compounds([...compoundsIn(before), ...added]) })])
    .consume(ENCHANTING.input).output(ENCHANTING.input).consume(ENCHANTING.lapis, offer + 1)
}
