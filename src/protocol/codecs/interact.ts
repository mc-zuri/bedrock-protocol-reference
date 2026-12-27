import type { PacketsOut } from '../packets.ts'

const target = (id: bigint) => ({ target_entity_id: id, target_runtime_entity_id: Number(id) })

export const openInventory = (state: { readonly player: { readonly entityId: bigint } }): PacketsOut['interact'] =>
  ({ action_id: 'open_inventory', ...target(state.player.entityId), has_position: false })

/** The client points at an entity before it clicks it. */
export const lookAtEntity = (entityId: bigint): PacketsOut['interact'] => ({ action_id: 'mouse_over_entity', ...target(entityId), has_position: true, position: { x: 0, y: 0, z: 0 } })
