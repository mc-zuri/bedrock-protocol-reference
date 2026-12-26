import type { Element, Merged, PacketsIn } from '../../protocol/packets.ts'
import { areaOf } from './areas.ts'
import type { Handler } from './handler.ts'

type Transaction = PacketsIn['inventory_transaction']['transaction']
type Actions = NonNullable<Transaction['actions']>
type Action = Merged<Element<NonNullable<Transaction['inventory_actions']>> | Element<Actions> | Element<Extract<Actions, { actions: unknown }>['actions']>>

const actionsOf = ({ inventory_actions: flat, actions }: Transaction): Action[] => flat ?? (actions && 'actions' in actions ? actions.actions : actions) ?? []

/** What the player picks up from the ground comes in one of these, not in an inventory_slot. */
export const inventoryTransaction: Handler<'inventory_transaction'> = (state, packet) => {
  for (const action of actionsOf(packet.transaction)) {
    const area = areaOf(action.inventory_id ?? action.window_id, state)
    if (action.source_type !== 'container' || !area || action.slot === undefined) continue
    const item = state.globals.items.read(action.new_item)
    if (item && action.new_item_stack_id) item.stackId = action.new_item_stack_id
    if (!item || item.stackId) state.inventory.setSlot(area, action.slot, item)
  }
}
