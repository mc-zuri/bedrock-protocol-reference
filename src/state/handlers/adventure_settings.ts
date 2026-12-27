import type { Handler } from './handler.ts'

/** Until 1.19.0, what the player may do in the world: the client says it again when the player begins or ends to fly. */
export const adventureSettings: Handler<'adventure_settings'> = ({ player }, settings) => { player.settings = settings }
