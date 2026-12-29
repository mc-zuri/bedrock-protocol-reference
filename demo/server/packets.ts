// The last packets, for the debug panel.
import type { Connection } from '../../src/client/connection.ts'
import type { PacketSeen } from '../shared/messages.ts'

const KEPT = 60
/** One of the last so many of the same name is counted on: those of each tick take one line, not all of them. */
const NEAR = 6

export class Packets {
  readonly last: PacketSeen[] = []
  tick = 0

  /** Before the client uses the connection. */
  constructor (connection: Connection) {
    connection.on('packet', ({ data: { name } }) => { this.seen(name, false) })
    const queue = connection.queue.bind(connection)
    connection.queue = (name, params) => {
      this.seen(name, true)
      queue(name, params)
    }
  }

  private seen (name: string, out: boolean): void {
    const { last, tick } = this, known = last.findLastIndex(packet => packet.name === name && packet.out === out)
    const [before] = known >= 0 && known >= last.length - NEAR ? last.splice(known, 1) : []
    last.push({ name, out, tick, count: (before?.count ?? 0) + 1 })
    if (last.length > KEPT) last.shift()
  }
}
