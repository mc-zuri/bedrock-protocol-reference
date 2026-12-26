import type { Build, To } from './action.ts'
import { tagsOf, withTags } from './result.ts'
import { SMITHING } from './slots.ts'
import type { Item, ItemLike } from '../protocol/items.ts'
import { compound, string, type Tagged } from '../protocol/nbt.ts'
import { recipeFor } from '../state/recipes.ts'

const trim = (material: Item, template: Item) => compound({
  Material: string(material.name.replace(/_(ingot|shard|lazuli|brick)$/, '')),
  Pattern: string(template.name.replace(/_armor_trim_smithing_template$/, ''))
})

/** Upgrades the item in the table, or trims armor. */
export const smithItem: Build<To> = (draft, { to }) => {
  const { state } = draft, { items, version: { protocol } } = state.globals
  const template = draft.at(SMITHING.template)
  const used = [...(template ? [SMITHING.template] : []), SMITHING.input, SMITHING.material]
  const input = draft.need(SMITHING.input)
  const after = (result: ItemLike, more: Tagged = {}): ItemLike[] => [withTags({ ...result, count: 1 }, { ...tagsOf(input, items), ...more })]
  if (protocol < 486) { // the server may not even list these recipes: the client knows them
    draft.craft({ type: 'non_implemented' }, after({ name: input.name.replace('diamond_', 'netherite_'), metadata: 0, count: 1 }))
  } else {
    const recipe = recipeFor(state, 'smithing_table', used.map(draft.need))
    draft.craft({ type: 'craft_recipe', recipe: recipe.id, times: 1 }, after(recipe.results[0] ?? input, recipe.kind === 'smithing_trim' && template ? { Trim: trim(draft.need(SMITHING.material), template) } : {}))
  }
  for (const place of template || protocol >= 582 ? used : used.reverse()) draft.consume(place)
  draft.output(to)
}
