import type { Handler } from './handler.ts'

/** After joining and after death; what changes it later is in update_attributes. */
export const setHealth: Handler<'set_health'> = ({ player: { attributes } }, { health }) => { attributes.set('minecraft:health', health) }
