import type { PacketsOut } from '../packets.ts'

export const virtualClosed = (session: bigint, asked = false): PacketsOut['virtual_container_close'] => ({ session_id: session, kind: 'closed', cause: asked ? 'server_requested' : 'user_closed' })
