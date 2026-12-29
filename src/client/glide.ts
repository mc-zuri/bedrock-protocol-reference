// How the player glides with an elytra, where mineflayer-pathfinder plans it too rough.
import type { EngineBody } from '../physics/prismarine-physics.d.ts'

export const ROCKET = 'firework_rocket'
/** Who comes down faster than this, in blocks a tick, falls for the server, and gets hurt. */
const FALLS = -0.5
/** From here on the player looks no more down. */
const SINKS = -0.35

/** The pitch, in radians up, for who rises so much in a tick: the plugin dives at where it lands. */
export const pullUp = (pitch: number, rise: number): number => rise < SINKS ? Math.max(pitch, 0) : pitch

/** The server does not always take a glide that begins while the player still rises. */
export const isEarly = ({ onGround, isInWater, vel }: Readonly<EngineBody>): boolean => !onGround && !isInWater && vel.y > 0

/** Moves a copy of the body by a tick as the player would go. */
export function foreseeGlide (copy: EngineBody, simulate: (copy: EngineBody) => EngineBody): EngineBody {
  const { elytraFlying: glides, vel: { y } } = copy
  if (isEarly(copy)) copy.control!.jump = false
  if (glides) copy.pitch = pullUp(copy.pitch!, y)
  const moved = simulate(copy)
  // the plugin takes no glide that runs into something: here none that hurts either
  if (glides && moved.onGround && y < FALLS) moved.isCollidedHorizontally = true
  return moved
}
