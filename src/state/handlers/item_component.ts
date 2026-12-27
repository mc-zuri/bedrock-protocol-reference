import { shortName } from '../../protocol/items.ts'
import { compoundIn } from '../../protocol/nbt.ts'
import type { NBT, Tag } from '../../protocol/packets.ts'
import type { Handler } from './handler.ts'

const collectStrings = (tag: Tag | undefined, out: Set<string>): void => {
  if (tag?.type !== 'list' || tag.value.type !== 'string') return
  for (const name of tag.value.value as string[]) out.add(shortName(name))
}

/** Extracts `item_tags` and `minecraft:tags.tags` from item_component or 1.21.60+ item_registry NBT entries. */
export function loadItemTags (target: Map<string, Set<string>>, entries: readonly { readonly name: string, readonly nbt?: NBT | undefined }[]): void {
  for (const { name, nbt } of entries) {
    const components = nbt ? compoundIn(nbt.value['components']) : undefined
    if (!components) continue
    const tags = new Set<string>()
    collectStrings(components['item_tags'], tags)
    collectStrings(compoundIn(components['minecraft:tags'])?.['tags'], tags)
    if (tags.size) target.set(shortName(name), tags)
  }
}

/** Custom item components and item_tags sent by vanilla/Behavior Packs. */
export const itemComponent: Handler<'item_component'> = ({ globals }, { entries }) => {
  loadItemTags(globals.itemTags, entries)
}
