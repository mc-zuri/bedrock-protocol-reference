import type { Handler } from './handler.ts'

interface Listed { uuid: string, entity_unique_id: bigint | number, username: string, xbox_user_id: string }

/** Who joins and who leaves. The first list comes before start_game, and already has the player: who that is shows only later. */
export const playerList: Handler<'player_list'> = ({ listed }, { records }) => {
  // from 1.26.40 the records are not in an object of their own
  const all = (Array.isArray(records) ? records : records.records) as Array<Listed | { uuid: string } | undefined>
  for (const one of all) {
    if (!one) continue
    if ('username' in one) listed.set(BigInt(one.entity_unique_id), { name: one.username, xuid: one.xbox_user_id, uuid: one.uuid })
    else for (const [id, { uuid }] of listed) if (uuid === one.uuid) listed.delete(id)
  }
}
