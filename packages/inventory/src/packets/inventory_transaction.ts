import { own } from '../inventory.ts'
import type { MCProtocol, PacketsOut, Vec3 } from '@bedrock-reference/core'
import { blockKey, type Context, type State } from '../state.ts'
import { runtimeId } from './runtime-id.ts'

type Out = PacketsOut['inventory_transaction']
type Data = NonNullable<Out['transaction']['transaction_data']>
type UseItem = MCProtocol.Bedrock.Write.Types.TransactionUseItem
const ZERO: Vec3 = { x: 0, y: 0, z: 0 }

/** The runtime id that the client knows a block by. */
export const blockAt = (state: State, position: Vec3): number => state.blocks.get(blockKey(position)) ?? 0

/** Uses the item in the hand on a block. `at` is where on the block, from 0 to 1. */
export function clickBlock (state: State, context: Context, { position, face, at }: { position: Vec3, face: number, at: Vec3 }): Out {
  return useItem(state, context, { action_type: 'click_block', block_position: position, face, click_pos: at, block_runtime_id: blockAt(state, position) })
}

/** Uses the item in the hand in the air: it wears armor, for example. */
export const clickAir = (state: State, context: Context): Out => useItem(state, context, { action_type: 'click_air', block_position: ZERO, face: 255, click_pos: ZERO, block_runtime_id: 0 })

export function clickEntity (state: State, context: Context, entityId: bigint): Out {
  // the item has the form of the version, which the type cannot tell
  const data = { ...hand(state, context), hand: 'main_hand', entity_runtime_id: runtimeId(entityId, context), action_type: 'interact', click_pos: ZERO } as Data
  return transaction(context, 'item_use_on_entity', data)
}

function useItem (state: State, context: Context, use: Pick<UseItem, 'action_type' | 'block_position' | 'face' | 'click_pos' | 'block_runtime_id'>): Out {
  return transaction(context, 'item_use', { ...hand(state, context), ...use, hand: 'main_hand', trigger_type: 'player_input', client_prediction: 'success', client_cooldown_state: 'off' })
}

const hand = (state: State, { items }: Context) => ({ hotbar_slot: state.selected, held_item: items.writeHeld(state.inventory.at(own(state.selected)), 'click'), player_pos: state.position })

function transaction ({ version: { transactionForm: form } }: Context, type: 'item_use' | 'item_use_on_entity', data: Data): Out {
  const what = { transaction_type: type, transaction_data: data }
  if (form === 'flat') return { transaction: { legacy_request_id: 0, network_ids: false, inventory_actions: [], ...what } }
  return { transaction: { legacy: { legacy_request_id: 0 }, actions: form === 'nested' ? { network_ids: false, actions: [] } : [], ...what } }
}
