import type { PacketsIn } from '@bedrock-reference/core'
import type { Context, State } from '../state.ts'

/** Takes what a packet says into the state. It sends nothing; it ends when the columns are read. */
export type Handler<Name extends keyof PacketsIn> = (packet: PacketsIn[Name], state: State, context: Context) => void | Promise<void>
