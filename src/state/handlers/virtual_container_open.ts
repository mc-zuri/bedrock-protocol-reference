import type { Handler } from './handler.ts'

export const virtualContainerOpen: Handler<'virtual_container_open'> = ({ screen }, { session_id: session, title }) => { screen.virtual = { session, title } }
