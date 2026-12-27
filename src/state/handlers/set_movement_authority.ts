import type { MovementAuthority } from '../player.ts'
import type { Handler } from './handler.ts'

const AUTHORITIES: ReadonlySet<string> = new Set(['client', 'server', 'server_with_rewind'])

/** Switches whether the client or server owns movement prediction. */
export const setMovementAuthority: Handler<'set_movement_authority'> = ({ player }, { movement_authority: authority }) => {
  if (typeof authority === 'string' && AUTHORITIES.has(authority)) player.movementAuthority = authority as MovementAuthority
}
