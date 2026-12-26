import { runtimeId } from './runtime-id.ts'
import type { Context } from '../items.ts'
import type { MCProtocol, PacketsOut, Vec3 } from '../packets.ts'
import { own } from '../../state/inventory.ts'
import type { ClientState } from '../../state/state.ts'

type Out = PacketsOut['inventory_transaction']
type Data = NonNullable<Out['transaction']['transaction_data']>
type UseItem = MCProtocol.Bedrock.Write.Types.TransactionUseItem
const ZERO: Vec3 = { x: 0, y: 0, z: 0 }

/** Uses the item in the hand on a block, which it names by its runtime id. `at` is where on the block, from 0 to 1. */
export function clickBlock (state: ClientState, { position, face, at, block }: { position: Vec3, face: number, at: Vec3, block: number }): Out {
  return useItem(state, { action_type: 'click_block', block_position: position, face, click_pos: at, block_runtime_id: block })
}

/** Uses the item in the hand in the air: it wears armor, for example. */
export const clickAir = (state: ClientState): Out => useItem(state, { action_type: 'click_air', block_position: ZERO, face: 255, click_pos: ZERO, block_runtime_id: 0 })

/** Breaks a block, on a server that leaves it to the client. */
export const breakBlock = (state: ClientState, { position, face }: { position: Vec3, face: number }): Out => useItem(state, { action_type: 'break_block', block_position: position, face, click_pos: ZERO, block_runtime_id: 0 })

export function clickEntity (state: ClientState, entityId: bigint): Out {
  // the item has the form of the version, which the type cannot tell
  const data = { ...hand(state), hand: 'main_hand', entity_runtime_id: runtimeId(entityId, state.globals), action_type: 'interact', click_pos: ZERO } as Data
  return transaction(state.globals, 'item_use_on_entity', data)
}

function useItem (state: ClientState, use: Pick<UseItem, 'action_type' | 'block_position' | 'face' | 'click_pos' | 'block_runtime_id'>): Out {
  return transaction(state.globals, 'item_use', { ...hand(state), ...use, hand: 'main_hand', trigger_type: 'player_input', client_prediction: 'success', client_cooldown_state: 'off' })
}

const hand = (state: ClientState) => ({ hotbar_slot: state.player.selected, held_item: state.globals.items.writeHeld(state.inventory.at(own(state.player.selected)), 'click'), player_pos: state.player.position })

function transaction ({ version: { transactionForm: form } }: Context, type: 'item_use' | 'item_use_on_entity', data: Data): Out {
  const what = { transaction_type: type, transaction_data: data }
  if (form === 'flat') return { transaction: { legacy_request_id: 0, network_ids: false, inventory_actions: [], ...what } }
  return { transaction: { legacy: { legacy_request_id: 0 }, actions: form === 'nested' ? { network_ids: false, actions: [] } : [], ...what } }
}
