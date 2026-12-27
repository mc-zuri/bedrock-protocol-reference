import type { Handler } from './handler.ts'

interface Listed { entity_unique_id?: bigint | number, xbox_user_id?: string }

/** The first list comes before start_game, and already has the player: who that is shows only later. */
export const playerList: Handler<'player_list'> = ({ xuids }, { records }) => {
  // from 1.26.40 the records are not in an object of their own
  const all = (Array.isArray(records) ? records : records.records) as Array<Listed | undefined>
  for (const one of all) if (one?.entity_unique_id !== undefined && one.xbox_user_id) xuids.set(BigInt(one.entity_unique_id), one.xbox_user_id)
}
