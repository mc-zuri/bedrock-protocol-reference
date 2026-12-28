import type { PacketsOut, Vec3 } from '../packets.ts'

/** Until 1.18.0 the client asks for the experience of what it has smelted. */
export const experienceOrb = (position: Vec3, count = 1): PacketsOut['spawn_experience_orb'] => ({ position, count })
