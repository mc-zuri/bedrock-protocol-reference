import type { PacketsOut, Vec3 } from '../packets.ts'

const target = (id: bigint) => ({ target_entity_id: id, target_runtime_entity_id: Number(id) })

/** Of what the player rides. */
export const openMount = (entityId: bigint): PacketsOut['interact'] => ({ action_id: 'open_inventory', ...target(entityId), has_position: false })
export const openInventory = (state: { readonly player: { readonly entityId: bigint } }): PacketsOut['interact'] => openMount(state.player.entityId)

/** The client points at an entity before it clicks it. */
export const lookAtEntity = (entityId: bigint, position: Vec3 = { x: 0, y: 0, z: 0 }): PacketsOut['interact'] => ({ action_id: 'mouse_over_entity', ...target(entityId), has_position: true, position })

/** It points at no entity any more. */
export const lookAway = (): PacketsOut['interact'] => ({ action_id: 'mouse_over_entity', ...target(0n), has_position: false, position: { x: 0, y: 0, z: 0 } })

/** The player gets off, and stands at `position`: its eyes. */
export const leaveVehicle = (entityId: bigint, position: Vec3): PacketsOut['interact'] => ({ action_id: 'leave_vehicle', ...target(entityId), has_position: true, position })
