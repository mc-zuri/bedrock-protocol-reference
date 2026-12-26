// item_stack_request and item_stack_response, the same on every version, and their forms in packets.
import type { Item, ItemLike, Ingredient } from './items.ts'
import type { ContainerName, Element, MCProtocol, Merged, PacketsIn, PacketsOut, PacketsSent } from '@bedrock-reference/core'
import type { Context } from './state.ts'
import type { VersionInfo } from './version.ts'

/** A slot as a request names it. A negative stack id is the stack that the request with that id has put there. */
export interface SlotRef { container: ContainerName, slot: number, stackId: number, /** a bundle's id */ dynamicId?: number }

export type Action =
  | { type: 'take' | 'place' | 'place_in_container' | 'take_out_container', count: number, source: SlotRef, destination: SlotRef }
  | { type: 'swap', source: SlotRef, destination: SlotRef }
  | { type: 'drop', count: number, source: SlotRef, randomly: boolean }
  | { type: 'destroy' | 'consume', count: number, source: SlotRef }
  | { type: 'create', result: number }
  | { type: 'lab_table_combine' | 'non_implemented' }
  | { type: 'beacon_payment', primary: number, secondary: number }
  | { type: 'mine_block', hotbarSlot: number, durability: number, stackId: number }
  | { type: 'craft_recipe', recipe: number, times: number }
  | { type: 'craft_recipe_auto', recipe: number, times: number, ingredients: Ingredient[] }
  | { type: 'craft_creative', entry: number, times: number }
  | { type: 'optional', recipe: number, /** in the request's names */ name: number }
  | { type: 'craft_grindstone_request', recipe: number, times: number, cost: number }
  | { type: 'craft_loom_request', pattern: string, times: number }
  | { type: 'craft_disc_press', track: string, times: number }
  | { type: 'results_deprecated', items: ItemLike[], times: number }

/** Which text the server has to filter: from 1.19.30 on. */
export type Cause = 'anvil_text' | 'cartography_text'

export interface Request { id: number, actions: Action[], names: string[], cause?: Cause | undefined }

export interface ResponseSlot { container: ContainerName, dynamicId?: number, slot: number, count: number, stackId: number, name: string, /** the name as the server has filtered it: from 1.21.50 on */ filteredName?: string, durability: number }
export interface Response { id: number, /** 0 is accepted */ status: number, slots: ResponseSlot[] }

const NO_CAUSE = -1

type ActionOut = MCProtocol.Bedrock.Write.Types.ItemStackRequest['actions'][number]
type SlotOut = MCProtocol.Bedrock.Write.Types.StackRequestSlotInfo
type RequestIn = Element<PacketsSent['item_stack_request']['requests']>
type ActionIn = Merged<Element<RequestIn['actions']>>
type SlotIn = Merged<MCProtocol.Bedrock.Read.Types.StackRequestSlotInfo>
type ContainerIn = { container_id?: number | undefined, slot_type?: SlotIn['slot_type'] }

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

/** The requests of an item_stack_request packet. */
export function readRequests (packet: PacketsSent['item_stack_request'], context: Context): Request[] {
  return packet.requests.map(raw => {
    const cause = 'cause' in raw && (raw.cause === 'anvil_text' || raw.cause === 'cartography_text') ? raw.cause : undefined
    return { id: raw.request_id, actions: raw.actions.map(action => readAction(action, context)), names: raw.custom_names, ...(cause && { cause }) }
  })
}

function readAction (raw: ActionIn, { version, items }: Context): Action {
  const { type_id: type, count = 0, times_crafted: times = 1, recipe_network_id: recipe = 0 } = raw
  const source = () => readSlot(raw.source, version)
  const destination = () => readSlot(raw.destination, version)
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

function readSlot (raw: SlotIn | undefined, version: VersionInfo): SlotRef {
  if (!raw) throw new Error('An action has no slot')
  return { ...readContainer(raw, version), slot: raw.slot ?? raw.slot_id ?? 0, stackId: raw.stack_id ?? 0 }
}

function readContainer ({ slot_type: type, container_id: number }: ContainerIn, { containerNumbers }: VersionInfo): { container: ContainerName, dynamicId?: number } {
  const { container_id: id, dynamic_container_id: dynamicId } = typeof type === 'object' ? type : { container_id: type }
  const container = typeof id === 'string' ? id : containerNumbers?.byNumber[id ?? number ?? -1]
  if (!container) throw new Error(`Unknown container ${id ?? number}`)
  return { container, ...(dynamicId && { dynamicId }) }
}

/** The responses of an item_stack_response packet. */
export function readResponses (packet: PacketsIn['item_stack_response'], version: VersionInfo): Response[] {
  return packet.responses.map(({ request_id: id, status, result, containers }) => ({
    id,
    status: typeof status === 'string' ? Number(status !== 'ok') : status ?? result ?? 0, // every other name is an error
    slots: (containers ?? []).flatMap(container => container.slots.map(slot => ({
      ...readContainer(container, version),
      slot: slot.slot,
      count: slot.count,
      stackId: slot.item_stack_id ?? 0,
      name: slot.custom_name,
      ...(slot.filtered_custom_name !== undefined && { filteredName: slot.filtered_custom_name }),
      durability: slot.durability_correction ?? 0
    })))
  }))
}
