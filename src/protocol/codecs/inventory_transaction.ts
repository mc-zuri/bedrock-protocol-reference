import { runtimeId } from './runtime-id.ts'
import { AIR_FACE, type BlockFace, type HotbarSlot } from '../enums.ts'
import type { Context, Item } from '../items.ts'
import type { MCProtocol, PacketsOut, Vec3 } from '../packets.ts'

export interface HeldContext {
  readonly player: { readonly position: Vec3, readonly selected: HotbarSlot }
  readonly inventory: { readonly at: (place: { container: 'hotbar', slot: HotbarSlot }) => Item | undefined }
  readonly globals: Context
}

type Out = PacketsOut['inventory_transaction']
type Data = NonNullable<Out['transaction']['transaction_data']>
type UseItem = MCProtocol.Bedrock.Write.Types.TransactionUseItem
const ZERO: Vec3 = { x: 0, y: 0, z: 0 }

/** Uses the item in the hand on a block, which it names by its runtime id. `at` is where on the block, from 0 to 1. */
export function clickBlock (state: HeldContext, { position, face, at, block }: { position: Vec3, face: BlockFace, at: Vec3, block: number }): Out {
  return useItem(state, { action_type: 'click_block', block_position: position, face, click_pos: at, block_runtime_id: block })
}

/** Uses the item in the hand in the air: it wears armor, for example. */
export const clickAir = (state: HeldContext): Out => useItem(state, { action_type: 'click_air', block_position: ZERO, face: AIR_FACE, click_pos: ZERO, block_runtime_id: 0, trigger_type: 'unknown', client_prediction: 'failure' })

/** The use key goes up: a bow shoots. */
export function releaseItem (state: HeldContext): Out {
  const { player_pos: eyes, ...held } = hand(state)
  return transaction(state.globals, 'item_release', { ...held, action_type: 'release', head_pos: eyes, hand: 'main_hand' } as Data)
}

/** Breaks a block, on a server that leaves it to the client. */
export const breakBlock = (state: HeldContext, { position, face }: { position: Vec3, face: BlockFace }): Out => useItem(state, { action_type: 'break_block', block_position: position, face, click_pos: ZERO, block_runtime_id: 0 })

export function clickEntity (state: HeldContext, entityId: bigint, action: 'interact' | 'attack' = 'interact'): Out {
  // the item has the form of the version, which the type cannot tell
  const data = { ...hand(state), hand: 'main_hand', entity_runtime_id: runtimeId(entityId, state.globals), action_type: action, click_pos: ZERO } as Data
  return transaction(state.globals, 'item_use_on_entity', data)
}

function useItem (state: HeldContext, use: Pick<UseItem, 'action_type' | 'block_position' | 'face' | 'click_pos' | 'block_runtime_id'> & Partial<UseItem>): Out {
  return transaction(state.globals, 'item_use', { ...hand(state), hand: 'main_hand', trigger_type: 'player_input', client_prediction: 'success', client_cooldown_state: 'off', ...use })
}

const hand = (state: HeldContext) => ({
  hotbar_slot: state.player.selected,
  held_item: state.globals.items.writeHeld(state.inventory.at({ container: 'hotbar', slot: state.player.selected }), 'click'),
  player_pos: state.player.position
})

function transaction ({ version: { transactionForm: form } }: Context, type: 'item_use' | 'item_use_on_entity' | 'item_release', data: Data): Out {
  const what = { transaction_type: type, transaction_data: data }
  if (form === 'flat') return { transaction: { legacy_request_id: 0, network_ids: false, inventory_actions: [], ...what } }
  return { transaction: { legacy: { legacy_request_id: 0 }, actions: form === 'nested' ? { network_ids: false, actions: [] } : [], ...what } }
}
