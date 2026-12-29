import type { ConnectionOptions } from '../../src/index.ts'

/** A server to play on: how to get to it, and how it ends. */
export interface Running {
  connection: ConnectionOptions
  command: (line: string) => void
  /** What has gone wrong in it, for one that runs in the demo. */
  problems?: string[]
  stop: () => Promise<void>
}
