// Types for item_stack_request and item_stack_response, uniform across all Bedrock versions.
import type { Ingredient, ItemLike } from '../items.ts'
import type { ContainerName } from '../packets.ts'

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

export interface ResponseSlot {
  container: ContainerName
  dynamicId?: number
  slot: number
  count: number
  stackId: number
  name: string
  /** the name as the server has filtered it: from 1.21.50 on */
  filteredName?: string
  durability: number
}

export interface Response {
  id: number
  /** 0 (`ItemStackResult.Success`) is accepted */
  status: number
  slots: ResponseSlot[]
}
