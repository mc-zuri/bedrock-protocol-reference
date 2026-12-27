import type { ItemCodec, ItemLike } from '../items.ts'
import type { PacketsOut } from '../packets.ts'

/** Before 1.20.50 the client says each craft of a crafting table, or of the inventory's grid, besides its request. */
export const craftingEvent = (items: ItemCodec, uuid: string, result: ItemLike, atTable: boolean): PacketsOut['crafting_event'] => {
  const item = items.writePlain(result)
  return {
    window_id: 'inventory', recipe_type: atTable ? 'crafting' : 'inventory', recipe_id: uuid, input: [],
    result: ['auxiliary_value' in item ? item : { ...item, has_stack_id: 0 }]
  } as PacketsOut['crafting_event']
}
