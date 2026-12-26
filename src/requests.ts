// item_stack_request and item_stack_response, the same on every version, and their forms in packets.
import type { Ingredient, Item, ItemCodec, ItemLike } from './items.ts'

/** A slot as a request names it. A negative stack id is the stack that the request with that id has put there. */
export interface SlotRef { container: string, slot: number, stackId: number, /** a bundle's id */ dynamicId?: number }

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

export interface Request { id: number, actions: Action[], names: string[], cause?: Cause }

export interface ResponseSlot { container: string, dynamicId?: number, slot: number, count: number, stackId: number, name: string, durability: number }
export interface Response { id: number, /** 0 is accepted */ status: number, slots: ResponseSlot[] }

const NO_CAUSE = -1

export class RequestCodec {
  readonly items: ItemCodec

  constructor (items: ItemCodec) {
    this.items = items
  }

  private get version () { return this.items.version }

  /** The params of an item_stack_request packet. */
  write (requests: Request[]): any {
    return {
      requests: requests.map(({ id, actions, names, cause }) => ({
        request_id: id,
        actions: actions.map(action => {
          if (!this.version.actions.has(action.type)) throw new Error(`Bedrock ${this.version.version} has no ${action.type} action`)
          return { type_id: action.type, legacy_type_id: this.version.legacyActionId(action.type), ...this.writeAction(action) }
        }),
        custom_names: names,
        cause: cause ?? NO_CAUSE
      }))
    }
  }

  // Fields that a version does not have are ignored when it is written.
  private writeAction (action: Action): any {
    switch (action.type) {
      case 'take': case 'place': case 'place_in_container': case 'take_out_container':
        return { count: action.count, source: this.writeSlot(action.source), destination: this.writeSlot(action.destination) }
      case 'swap': return { source: this.writeSlot(action.source), destination: this.writeSlot(action.destination) }
      case 'drop': return { count: action.count, source: this.writeSlot(action.source), randomly: action.randomly }
      case 'destroy': case 'consume': return { count: action.count, source: this.writeSlot(action.source) }
      case 'create': return { result_slot_id: action.result }
      case 'beacon_payment': return { primary_effect: action.primary, secondary_effect: action.secondary }
      case 'mine_block': return { hotbar_slot: action.hotbarSlot, predicted_durability: action.durability, network_id: action.stackId }
      case 'craft_recipe': return { recipe_network_id: action.recipe, times_crafted: action.times }
      case 'craft_recipe_auto':
        return { recipe_network_id: action.recipe, times_crafted: action.times, times_crafted_2: action.times, ingredients: this.version.ingredientForm === 'none' ? [] : action.ingredients.map(i => this.items.writeIngredient(i)) }
      case 'craft_creative': return { item_id: action.entry, creative_item_network_id: action.entry, times_crafted: action.times }
      case 'optional': return { recipe_network_id: action.recipe, filtered_string_index: action.name }
      case 'craft_grindstone_request': return { recipe_network_id: action.recipe, times_crafted: action.times, cost: action.cost }
      case 'craft_loom_request': return { pattern: action.pattern, times_crafted: action.times }
      case 'craft_disc_press': return { track_sound_event_id: action.track, times_crafted: action.times }
      case 'results_deprecated': return { result_items: action.items.map(i => this.items.writeResult(i)), times_crafted: action.times }
      case 'lab_table_combine': case 'non_implemented': return {}
    }
  }

  private writeSlot ({ container, slot, stackId, dynamicId }: SlotRef): any {
    const form = this.version.containerForm
    if (form === 'number') return { container_id: this.version.containerNumbers!.byName[container], slot_id: slot, stack_id: stackId }
    if (form === 'name') return { slot_type: container, slot, stack_id: stackId }
    return { slot_type: { container_id: container, dynamic_container_id: dynamicId ?? (form === 'full' ? undefined : 0) }, slot, stack_id: stackId }
  }

  /** The requests of an item_stack_request packet. */
  read (params: any): Request[] {
    return params.requests.map((raw: any) => ({
      id: raw.request_id,
      actions: raw.actions.map((action: any) => this.readAction(action)),
      names: raw.custom_names,
      ...(typeof raw.cause === 'string' && { cause: raw.cause })
    }))
  }

  private readAction (raw: any): Action {
    const type = raw.type_id
    const times = raw.times_crafted ?? 1
    switch (type) {
      case 'take': case 'place': case 'place_in_container': case 'take_out_container':
        return { type, count: raw.count, source: this.readSlot(raw.source), destination: this.readSlot(raw.destination) }
      case 'swap': return { type, source: this.readSlot(raw.source), destination: this.readSlot(raw.destination) }
      case 'drop': return { type, count: raw.count, source: this.readSlot(raw.source), randomly: raw.randomly }
      case 'destroy': case 'consume': return { type, count: raw.count, source: this.readSlot(raw.source) }
      case 'create': return { type, result: raw.result_slot_id }
      case 'beacon_payment': return { type, primary: raw.primary_effect, secondary: raw.secondary_effect }
      case 'mine_block': return { type, hotbarSlot: raw.hotbar_slot, durability: raw.predicted_durability, stackId: raw.network_id }
      case 'craft_recipe': return { type, recipe: raw.recipe_network_id, times }
      case 'craft_recipe_auto': return { type, recipe: raw.recipe_network_id, times, ingredients: (raw.ingredients ?? []).map((i: any) => this.items.readIngredient(i)) }
      case 'craft_creative': return { type, entry: raw.item_id ?? raw.creative_item_network_id, times }
      case 'optional': return { type, recipe: raw.recipe_network_id, name: raw.filtered_string_index }
      case 'craft_grindstone_request': return { type, recipe: raw.recipe_network_id, times, cost: raw.cost }
      case 'craft_loom_request': return { type, pattern: raw.pattern, times }
      case 'craft_disc_press': return { type, track: raw.track_sound_event_id, times }
      case 'results_deprecated': return { type, items: raw.result_items.map((i: any) => this.items.read(i)).filter((i: Item | undefined) => i), times }
      case 'lab_table_combine': case 'non_implemented': return { type }
    }
    throw new Error(`Unknown action type ${type}`)
  }

  private readSlot (raw: any): SlotRef {
    return { ...this.readContainer(raw), slot: raw.slot ?? raw.slot_id, stackId: raw.stack_id }
  }

  private readContainer (raw: any): { container: string, dynamicId?: number } {
    const id = raw.slot_type ?? raw.container_id
    if (typeof id === 'number') return { container: this.version.containerNumbers!.byNumber[id] ?? String(id) }
    if (typeof id === 'string') return { container: id }
    return { container: id.container_id, ...(id.dynamic_container_id && { dynamicId: id.dynamic_container_id }) }
  }

  /** The responses of an item_stack_response packet. */
  readResponses (params: any): Response[] {
    return params.responses.map((raw: any) => ({
      id: raw.request_id,
      status: raw.status === 'ok' ? 0 : raw.status === 'error' ? 1 : raw.status ?? raw.result,
      slots: (raw.containers ?? []).flatMap((container: any) => container.slots.map((slot: any) => ({
        ...this.readContainer(container),
        slot: slot.slot,
        count: slot.count,
        stackId: slot.item_stack_id ?? 0,
        name: slot.custom_name,
        durability: slot.durability_correction ?? 0
      })))
    }))
  }
}
