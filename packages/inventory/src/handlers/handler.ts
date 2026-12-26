import type { PacketsIn } from '@bedrock-reference/core'
import type { Context, State } from '../state.ts'

/** Takes what a packet says into the state. It does nothing else: it sends nothing and waits for nothing. */
export type Handler<Name extends keyof PacketsIn> = (packet: PacketsIn[Name], state: State, context: Context) => void
