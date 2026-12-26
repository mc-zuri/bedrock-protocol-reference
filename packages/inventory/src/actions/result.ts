// What an item is after a craft, as the client expects it: the order of the tags is the vanilla client's.
import type { Item, ItemCodec, ItemLike } from '../items.ts'
import { compoundIn, int, numberIn, root, stringIn, type Tagged } from '@bedrock-reference/core/nbt'

export const damageOf = (item: ItemLike): number => numberIn(item.nbt?.value['Damage']) ?? 0
export const customName = (item: ItemLike): string | undefined => stringIn(compoundIn(item.nbt?.value['display'])?.['Name'])

/** The tags of an item: one that wears out always has its damage. */
export const tagsOf = (item: ItemLike, items: ItemCodec, name = item.name): Tagged => ({ ...(items.durability(name) && { Damage: int(0) }), ...item.nbt?.value })

export const withTags = (item: ItemLike, tags: Tagged): ItemLike => {
  const { nbt: _, ...plain } = item
  return Object.keys(tags).length ? { ...plain, nbt: root(tags) } : plain
}

/** A result as a crafting grid gives it. */
export const worn = (item: Item, items: ItemCodec): ItemLike => withTags(item, tagsOf(item, items))
