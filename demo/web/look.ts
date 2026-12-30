// Where the player looks: the page turns it at once, and tells the server in each tick.
import { socket } from './page.ts'

const EVERY = 50
const STEEPEST = 89.9
export const wrap = (degrees: number): number => ((degrees + 180) % 360 + 360) % 360 - 180

/** In degrees: yaw 0 is to the south (+z), a pitch over 0 is down. */
export const look = { yaw: 0, pitch: 0 }
let turn = 0, changed = false

export function turnBy (yaw: number, pitch: number): void {
  look.yaw = wrap(look.yaw + yaw)
  look.pitch = Math.max(-STEEPEST, Math.min(STEEPEST, look.pitch + pitch))
  changed = true
}

socket.on('turned', now => {
  look.yaw = now.yaw
  look.pitch = now.pitch
  turn = now.turn
  changed = false
})
/** A click is for what the player looks at now. */
export function tellLook (): void {
  if (changed) socket.emit('look', { ...look, turn })
  changed = false
}
setInterval(tellLook, EVERY)
