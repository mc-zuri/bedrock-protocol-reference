import type { Vec3 } from './protocol/index.ts'

const EYES = 1.62
/** Down, up, north, south, west, east: the numbers of a block's faces. */
const FACES: Vec3[] = [{ x: 0, y: -1, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 0, z: 1 }, { x: -1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }]

/** The middle of a block's face, from 0 to 1 on the block. */
export function middleOf (face: number): Vec3 {
  const direction = FACES[face]
  if (!direction) throw new Error(`A block has no face ${face}`)
  return { x: 0.5 + direction.x / 2, y: 0.5 + direction.y / 2, z: 0.5 + direction.z / 2 }
}

export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })

/** Where to look from the eyes to see a point. */
export function rotationTo (eyes: Vec3, { x, y, z }: Vec3): { pitch: number, yaw: number } {
  const across = Math.hypot(x - eyes.x, z - eyes.z)
  return { pitch: -Math.atan2(y - eyes.y, across) * 180 / Math.PI, yaw: across ? -Math.atan2(x - eyes.x, z - eyes.z) * 180 / Math.PI : 0 }
}

/** The block's position under the player's feet. */
export const feet = ({ x, y, z }: Vec3): Vec3 => ({ x: Math.floor(x), y: Math.floor(y - EYES + 0.01), z: Math.floor(z) })
