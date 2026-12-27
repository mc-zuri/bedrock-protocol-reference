import type { Handler } from './handler.ts'

/** The server asks the client to close it, or says that it is closed. */
export const virtualContainerClose: Handler<'virtual_container_close'> = ({ screen }, { session_id: session, kind }) => {
  if (screen.virtual?.session !== session) return
  if (kind === 'request') screen.virtual.asked = true
  else screen.virtual = undefined
}
