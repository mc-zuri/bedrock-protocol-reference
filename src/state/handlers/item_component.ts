import { shortName } from '../../protocol/items.ts'
import { compoundIn } from '../../protocol/nbt.ts'
import type { Handler } from './handler.ts'

/** Custom item components and item_tags sent by vanilla/Behavior Packs. */
export const itemComponent: Handler<'item_component'> = ({ globals }, { entries }) => {
  for (const { name, nbt } of entries) {
    const components = compoundIn(nbt.value['components'])
    const list = components?.['item_tags']
    if (list?.type !== 'list' || list.value.type !== 'string') continue
    const tags = new Set((list.value.value as string[]).map(shortName))
    if (tags.size) globals.itemTags.set(shortName(name), tags)
  }
}
