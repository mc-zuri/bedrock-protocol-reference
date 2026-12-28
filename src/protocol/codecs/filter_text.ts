import type { PacketsOut } from '../packets.ts'

/** Until 1.18.10 the client asks the server to filter what is typed as a name. */
export const filterText = (text: string): PacketsOut['filter_text_packet'] => ({ text, from_server: false })
