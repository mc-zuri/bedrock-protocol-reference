import type { PacketsOut } from '../packets.ts'

/** The player wants to hear of a boss, or no more. From 1.26.60 every kind of this packet has all fields, and names the player no more. */
export const answerBar = (player: { readonly uniqueId: bigint }, { id, title, shown }: { readonly id: bigint, readonly title: string, readonly shown: boolean }): PacketsOut['boss_event'] => ({
  boss_entity_id: id, target_entity_id: id, player_id: player.uniqueId, type: shown ? 'register_player' : 'unregister_player', title, filtered_title: '', progress: 0, color: 'blue', overlay: 'progress'
}) as PacketsOut['boss_event']
