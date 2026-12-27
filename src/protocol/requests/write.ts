// Serializes uniform Request objects into version-specific item_stack_request packet params.
import type { Context } from '../items.ts'
import type { MCProtocol, PacketsOut } from '../packets.ts'
import type { VersionInfo } from '../version-info.ts'
import type { Action, Request, SlotRef } from './types.ts'

const NO_CAUSE = -1

type ActionOut = MCProtocol.Bedrock.Write.Types.ItemStackRequest['actions'][number]
type SlotOut = MCProtocol.Bedrock.Write.Types.StackRequestSlotInfo

/** An item_stack_request packet. Fields that a version does not have are left out when it is written. */
export function writeRequests (requests: Request[], { version, items }: Context): PacketsOut['item_stack_request'] {
  const slot = (ref: SlotRef) => writeSlot(ref, version)
  const fields = (action: Action): Omit<ActionOut, 'type_id'> => {
    switch (action.type) {
      case 'take': case 'place': case 'place_in_container': case 'take_out_container':
        return { count: action.count, source: slot(action.source), destination: slot(action.destination) }
      case 'swap': return { source: slot(action.source), destination: slot(action.destination) }
      case 'drop': return { count: action.count, source: slot(action.source), randomly: action.randomly }
      case 'destroy': case 'consume': return { count: action.count, source: slot(action.source) }
      case 'create': return { result_slot_id: action.result }
      case 'beacon_payment': return { primary_effect: action.primary, secondary_effect: action.secondary }
      case 'mine_block': return { hotbar_slot: action.hotbarSlot, predicted_durability: action.durability, network_id: action.stackId }
      case 'craft_recipe': return { recipe_network_id: action.recipe, times_crafted: action.times }
      case 'craft_recipe_auto': {
        const { ingredientForm: form } = version
        const ingredients = form === 'name' ? action.ingredients.map(i => items.writeNamedIngredient(i)) : form === 'network' ? action.ingredients.map(i => items.writeIngredient(i)) : []
        return { recipe_network_id: action.recipe, times_crafted: action.times, times_crafted_2: action.times, ingredients }
      }
      case 'craft_creative': { // one number, with another name in 1.16.201
        const entry = { item_id: action.entry, creative_item_network_id: action.entry, times_crafted: action.times }
        return entry
      }
      case 'optional': return { recipe_network_id: action.recipe, filtered_string_index: action.name }
      case 'craft_grindstone_request': return { recipe_network_id: action.recipe, times_crafted: action.times, cost: action.cost }
      case 'craft_loom_request': return { pattern: action.pattern, times_crafted: action.times }
      case 'craft_disc_press': return { track_sound_event_id: action.track, times_crafted: action.times }
      case 'results_deprecated': return { result_items: version.resultForm === 'descriptor' ? action.items.map(i => items.writeDescriptor(i)) : action.items.map(i => items.writePlain(i)), times_crafted: action.times }
      case 'lab_table_combine': case 'non_implemented': return {}
    }
  }
  return {
    requests: requests.map(({ id, actions, names, cause }) => ({
      request_id: id,
      actions: actions.map(action => {
        if (!version.actions.has(action.type)) throw new Error(`Bedrock ${version.version} has no ${action.type} action`)
        return { type_id: action.type, legacy_type_id: version.legacyActionId(action.type), ...fields(action) }
      }),
      custom_names: names,
      cause: cause ?? NO_CAUSE
    }))
  }
}

function writeSlot ({ container, slot, stackId, dynamicId }: SlotRef, { containerForm: form, containerNumbers: numbers }: VersionInfo): SlotOut {
  if (numbers) return { container_id: numbers.byName[container], slot_id: slot, stack_id: stackId }
  if (form === 'name') return { slot_type: container, slot, stack_id: stackId }
  return { slot_type: { container_id: container, dynamic_container_id: dynamicId ?? (form === 'full' ? undefined : 0) }, slot, stack_id: stackId }
}
