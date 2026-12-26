import type { PacketsIn } from '../../protocol/packets.ts'
import type { ClientState } from '../state.ts'

/** Takes what a packet says into the state. It does nothing else: it sends nothing and waits for nothing. */
export type Handler<Name extends keyof PacketsIn> = (state: ClientState, packet: PacketsIn[Name]) => void
