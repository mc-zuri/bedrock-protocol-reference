import type { Merged } from '../../protocol/packets.ts'
import type { Handler } from './handler.ts'

interface Entry { scoreboard_id: bigint, objective_name?: string | undefined, score?: number, entry_type?: string | number | undefined, entity_unique_id?: bigint | undefined, custom_name?: string | undefined }

/** Lines of objectives change or go. Until 1.16.210 the entries are in an object, and from 1.26.40 each says by itself whether it goes. */
export const setScore: Handler<'set_score'> = ({ scoreboard: { scores } }, packet) => {
  const inside: Merged<{ type: string | number, entries: Entry[] }> = Array.isArray(packet.entries) ? { entries: packet.entries as Entry[] } : packet.entries as { type: string, entries: Entry[] }
  const goes = (packet.action ?? inside.type) === 'remove'
  for (const { scoreboard_id: id, objective_name: objective = '', score = 0, entry_type: type, entity_unique_id: entityId, custom_name: name } of inside.entries!) {
    if (goes || type === 'remove') {
      // without the name it goes from all of them
      for (const [of, lines] of scores) if (!objective || of === objective) lines.delete(id)
      continue
    }
    const lines = scores.get(objective) ?? new Map()
    scores.set(objective, lines.set(id, { score, ...(entityId !== undefined && { entityId }), ...(name !== undefined && { name }) }))
  }
}
