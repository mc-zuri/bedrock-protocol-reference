import type { PacketsOut } from '../packets.ts'

/** The player wants to hear of a boss. From 1.26.60 every kind of this packet has all fields, and names the player no more. */
export const registerPlayer = (player: { readonly uniqueId: bigint }, { id, title }: { readonly id: bigint, readonly title: string }): PacketsOut['boss_event'] => ({
  boss_entity_id: id, target_entity_id: id, player_id: player.uniqueId, type: 'register_player', title, filtered_title: '', progress: 0, color: 'blue', overlay: 'progress'
}) as PacketsOut['boss_event']
