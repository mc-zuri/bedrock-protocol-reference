import type { PacketsOut, Vec3 } from '../packets.ts'

/** The client always names the slot after the last one of the hotbar. */
const SLOT = 9

/** The middle mouse button on a block. With `data` the server is asked for its contents too. */
export const pickBlock = ({ x, y, z }: Vec3, data = false): PacketsOut['block_pick_request'] => ({ x, y, z, add_user_data: data, selected_slot: SLOT })

/** The same on an entity, by the id that lasts, though the field has another name and no sign. */
export const pickEntity = (uniqueId: bigint, data = false): PacketsOut['entity_pick_request'] => ({ runtime_entity_id: BigInt.asUintN(64, uniqueId), selected_slot: SLOT, with_data: data })
