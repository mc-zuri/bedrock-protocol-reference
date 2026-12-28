// Deserializes version-specific item_stack_request and item_stack_response packets into uniform objects.
import type { Context, Item } from '../items.ts'
import type { ContainerName, Element, MCProtocol, Merged, PacketsIn, PacketsSent } from '../packets.ts'
import { resultNumber } from '../results.ts'
import type { Action, Request, Response, SlotRef } from './types.ts'

type RequestIn = Element<PacketsSent['item_stack_request']['requests']>
type ActionIn = Merged<Element<RequestIn['actions']>>
type SlotIn = Merged<MCProtocol.Bedrock.Read.Types.StackRequestSlotInfo>
type ContainerIn = Pick<SlotIn, 'container_id' | 'slot_type'>

/** The requests of an item_stack_request packet. */
export function readRequests (packet: PacketsSent['item_stack_request'], context: Context): Request[] {
  return packet.requests.map(raw => {
    const cause = 'cause' in raw && (raw.cause === 'anvil_text' || raw.cause === 'cartography_text') ? raw.cause : undefined
    return { id: raw.request_id, actions: raw.actions.map(action => readAction(action, context)), names: raw.custom_names, ...(cause && { cause }) }
  })
}

function readAction (raw: ActionIn, { items }: Context): Action {
  const { type_id: type, count = 0, times_crafted: times = 1, recipe_network_id: recipe = 0 } = raw
  const source = () => readSlot(raw.source)
  const destination = () => readSlot(raw.destination)
  switch (type) {
    case 'take': case 'place': case 'place_in_container': case 'take_out_container': return { type, count, source: source(), destination: destination() }
    case 'swap': return { type, source: source(), destination: destination() }
    case 'drop': return { type, count, source: source(), randomly: raw.randomly ?? false }
    case 'destroy': case 'consume': return { type, count, source: source() }
    case 'create': return { type, result: raw.result_slot_id ?? 0 }
    case 'beacon_payment': return { type, primary: raw.primary_effect ?? 0, secondary: raw.secondary_effect ?? 0 }
    case 'mine_block': return { type, hotbarSlot: raw.hotbar_slot ?? 0, durability: raw.predicted_durability ?? 0, stackId: raw.network_id ?? 0 }
    case 'craft_recipe': return { type, recipe, times }
    case 'craft_recipe_auto': return { type, recipe, times, ingredients: (raw.ingredients ?? []).map(i => items.readIngredient(i)) }
    case 'craft_creative': return { type, entry: raw.item_id ?? raw.creative_item_network_id ?? 0, times }
    case 'optional': return { type, recipe, name: raw.filtered_string_index ?? 0 }
    case 'craft_grindstone_request': return { type, recipe, times, cost: raw.cost ?? 0 }
    case 'craft_loom_request': return { type, pattern: raw.pattern ?? '', times }
    case 'craft_disc_press': return { type, track: raw.track_sound_event_id ?? '', times }
    case 'results_deprecated': return { type, items: (raw.result_items ?? []).map(i => items.read(i)).filter((i): i is Item => i !== undefined), times }
    case 'lab_table_combine': case 'non_implemented': return { type }
    default: throw new Error(`Unknown action type ${type}`)
  }
}

function readSlot (raw: SlotIn | undefined): SlotRef {
  if (!raw) throw new Error('An action has no slot')
  return { ...readContainer(raw), slot: raw.slot ?? raw.slot_id ?? 0, stackId: raw.stack_id ?? 0 }
}

function readContainer ({ slot_type: type, container_id: name }: ContainerIn): { container: ContainerName, dynamicId?: number } {
  const { container_id: container, dynamic_container_id: dynamicId } = typeof type === 'object' ? type : { container_id: type ?? name }
  if (typeof container !== 'string') throw new Error(`Unknown container ${container}`)
  return { container, ...(dynamicId && { dynamicId }) }
}

/** The responses of an item_stack_response packet. */
export function readResponses (packet: PacketsIn['item_stack_response']): Response[] {
  return packet.responses.map(({ request_id: id, status, result = status, containers }) => ({
    id,
    status: typeof result === 'string' ? resultNumber(result) : result ?? 0,
    slots: (containers ?? []).flatMap(container => container.slots.map(slot => ({
      ...readContainer(container),
      slot: slot.slot,
      count: slot.count,
      stackId: slot.item_stack_id ?? 0,
      name: slot.custom_name,
      ...(slot.filtered_custom_name !== undefined && { filteredName: slot.filtered_custom_name }),
      durability: slot.durability_correction ?? 0
    })))
  }))
}
