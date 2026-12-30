// How what flies is turned. The game turns these by where they fly, and not as the body of a mob: most have an animation for it, a trident has none.
const TURNED = /^(arrow|fireworks_rocket|wither_skull|wither_skull_dangerous|llama_spit)$/
const RADIANS = Math.PI / 180

/** The turn of the object, in radians and in the order YXZ, and what its animation gets, in degrees. */
export interface Turn { x: number, y: number, yaw: number, headYaw: number, pitch: number, bodyYaw: number }

export function turnOf (type: string, { yaw, pitch }: { yaw: number, pitch: number }): Turn | undefined {
  if (TURNED.test(type)) return { x: 0, y: Math.PI, yaw: 0, bodyYaw: 0, headYaw: yaw, pitch }
  // it stands on its shaft, with the points up
  if (type === 'thrown_trident') return { x: Math.PI / 2 - pitch * RADIANS, y: yaw * RADIANS, yaw: 0, bodyYaw: 0, headYaw: 0, pitch: 0 }
  return undefined
}
