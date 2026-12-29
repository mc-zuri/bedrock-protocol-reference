import { shortName } from '../../protocol/items.ts'
import { OVERWORLD } from '../environment.ts'
import type { Handler } from './handler.ts'

/** The time of newer versions. The first packet comes before the names of the clocks, and is the overworld's. */
export const syncWorldClocks: Handler<'sync_world_clocks'> = ({ environment: { clocks, clockNames }, player: { tick } }, packet) => {
  for (const { id, name, time, paused } of packet.clocks ?? []) {
    clockNames.set(String(id), shortName(name))
    clocks.set(shortName(name), { time, at: tick, paused })
  }
  for (const { clock_id: id, time, paused } of packet.sync_states ?? []) clocks.set(clockNames.get(String(id)) ?? OVERWORLD, { time, at: tick, paused })
}
