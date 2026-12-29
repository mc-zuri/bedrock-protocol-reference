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
/** What the client has done to the slots with the use, and the id by which the server confirms it. */
export interface Told {
  readonly id: number
  readonly changes: ReadonlyArray<{ readonly place: { readonly container: string, readonly slot: number }, readonly before: Item | undefined, readonly after: Item | undefined }>
}

const ARMOR = 6
/** The protocol from which the slots come before what is thrown. */
const THROWN_LAST = 1001
/** From 1.26.30 to 1.26.45 an action says that it has a window and flags, also when they are none. */
const PRESENT = { container_presence: true, flag_presence: true }
const ZERO: Vec3 = { x: 0, y: 0, z: 0 }

/** Uses the item in the hand on a block, which it names by its runtime id. `at` is where on the block, from 0 to 1. */
export function clickBlock (state: HeldContext, { position, face, at, block }: { position: Vec3, face: BlockFace, at: Vec3, block: number }, told?: Told, prediction: 'success' | 'failure' = 'success', trigger: 'player_input' | 'simulation_tick' = 'player_input'): Out {
  return useItem(state, { action_type: 'click_block', block_position: position, face, click_pos: at, block_runtime_id: block, client_prediction: prediction, trigger_type: trigger }, told)
}

/** Uses the item in the hand in the air: it wears armor, for example. */
export const clickAir = (state: HeldContext, told?: Told): Out => useItem(state, { action_type: 'click_air', block_position: ZERO, face: AIR_FACE, click_pos: ZERO, block_runtime_id: 0, trigger_type: 'unknown', client_prediction: 'failure' }, told)

/** The use key goes up: a bow shoots. */
export function releaseItem (state: HeldContext, told?: Told): Out {
  const { player_pos: eyes, ...held } = hand(state)
  return transaction(state.globals, 'item_release', { ...held, action_type: 'release', head_pos: eyes, hand: 'main_hand' } as Data, told)
}

/** Throws what `told` takes from the hand out into the world. */
export const dropItem = (state: HeldContext, thrown: Item, told: Told): Out => transaction(state.globals, 'normal', undefined, { ...told, thrown })

/** A book is written on: the old one is given up for one from nowhere. An id only when it has become another item. */
export const changeBook = (globals: Context, told: Told): Out => transaction(globals, 'normal', undefined, { ...told, traded: true })

/** Asks the server to say again what is in the slots. */
export const mismatch = (globals: Context): Out => transaction(globals, 'inventory_mismatch', undefined)

/** Breaks a block, on a server that leaves it to the client, with the tool as it was before. */
export function breakBlock (state: HeldContext, { position, face }: { position: Vec3, face: BlockFace }, told?: Told): Out {
  const tool = told?.changes[0]?.before
  return useItem(state, { action_type: 'break_block', block_position: position, face, click_pos: ZERO, block_runtime_id: 0, ...(tool && { held_item: state.globals.items.writeHeld(tool, 'click') }) }, told)
}

export function clickEntity (state: HeldContext, entityId: bigint, action: 'interact' | 'attack' = 'interact', at: Vec3 = ZERO): Out {
  // the item has the form of the version, which the type cannot tell
  const data = { ...hand(state), hand: 'main_hand', entity_runtime_id: runtimeId(entityId, state.globals), action_type: action, click_pos: at } as Data
  return transaction(state.globals, 'item_use_on_entity', data)
}

function useItem (state: HeldContext, use: Pick<UseItem, 'action_type' | 'block_position' | 'face' | 'click_pos' | 'block_runtime_id'> & Partial<UseItem>, told?: Told): Out {
  return transaction(state.globals, 'item_use', { ...hand(state), hand: 'main_hand', trigger_type: 'player_input', client_prediction: 'success', client_cooldown_state: 'off', ...use }, told)
}

const hand = (state: HeldContext) => ({
  hotbar_slot: state.player.selected,
  held_item: state.globals.items.writeHeld(state.inventory.at({ container: 'hotbar', slot: state.player.selected }), 'click'),
  player_pos: state.player.position
})

function transaction ({ version, items }: Context, type: 'normal' | 'inventory_mismatch' | 'item_use' | 'item_use_on_entity' | 'item_release', data: Data | undefined, { id, changes, thrown, traded }: Told & { thrown?: Item, traded?: boolean } = { id: 0, changes: [] }): Out {
  const { transactionForm: form, inventoryContainer, protocol } = version, what = { transaction_type: type, ...(data && { transaction_data: data }) }
  const write = (item: Item | undefined) => items.writeHeld(item, 'change')
  const slots = changes.flatMap(({ place, before, after }) => place.container === 'armor' ? [] : [{
    source_type: 'container', window_id: 0, inventory_id: form === 'flat' ? 0 : 'inventory', slot: place.slot, old_item: write(before), new_item: write(after)
  }])
  const out = thrown ? [{ source_type: 'world_interaction', flags: 0, slot: 0, old_item: write(undefined), new_item: write(thrown) }] : []
  const creative = traded ? changes.flatMap(({ before, after }) => [[undefined, before], [after, undefined]].map(([old, now], slot) => ({ source_type: 'creative', slot, old_item: write(old), new_item: write(now) }))) : []
  const actions = (protocol >= THROWN_LAST ? [...slots, ...out, ...creative] : [...out, ...slots, ...creative]).map(action => ({ ...PRESENT, ...action }))
  const by = Map.groupBy(changes.filter(({ after }) => after && id), ({ place }) => place.container === 'armor' ? ARMOR : inventoryContainer)
  // the server needs the id for the stacks that are left only
  const legacy = by.size ? { legacy_request_id: id, legacy_transactions: [...by].map(([container_id, all]) => ({ container_id, changed_slots: all.map(({ place }) => ({ slot_id: place.slot })) })) } : { legacy_request_id: 0 }
  if (form === 'flat') return { transaction: { ...legacy, network_ids: false, inventory_actions: actions, ...what } } as Out
  return { transaction: { legacy, actions: form === 'nested' ? { network_ids: false, actions } : actions, ...what } } as Out
}
