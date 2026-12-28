import type { BlockFace } from '../protocol/enums.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { blockKey } from '../state/world.ts'

/** Down, up, north, south, west, east: the normals of a block's faces. */
const FACES: Readonly<Record<BlockFace, Vec3>> = {
  0: { x: 0, y: -1, z: 0 },
  1: { x: 0, y: 1, z: 0 },
  2: { x: 0, y: 0, z: -1 },
  3: { x: 0, y: 0, z: 1 },
  4: { x: -1, y: 0, z: 0 },
  5: { x: 1, y: 0, z: 0 }
}

export const directionOf = (face: BlockFace): Vec3 => FACES[face]

/** The face of a block that looks at a cell next to it. */
export const faceTowards = (block: Vec3, cell: Vec3): BlockFace | undefined =>
  ([0, 1, 2, 3, 4, 5] as const).find(face => blockKey(add(block, directionOf(face))) === blockKey(cell))

/** The middle of a block's face, from 0 to 1 on the block. */
export function middleOf (face: BlockFace): Vec3 {
  const direction = directionOf(face)
  return { x: 0.5 + direction.x / 2, y: 0.5 + direction.y / 2, z: 0.5 + direction.z / 2 }
}

/** The face that a way goes to: that of its longest side. */
export function faceAlong ({ x, y, z }: Vec3): BlockFace {
  const [across, up, along] = [Math.abs(x), Math.abs(y), Math.abs(z)] as const
  if (up > across && up > along) return y > 0 ? 1 : 0
  return across > along ? (x > 0 ? 5 : 4) : (z > 0 ? 3 : 2)
}

export const subtract = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })

/** Where to look from the eyes to see a point. */
export function rotationTo (eyes: Vec3, { x, y, z }: Vec3): { pitch: number, yaw: number } {
  const across = Math.hypot(x - eyes.x, z - eyes.z)
  return { pitch: -Math.atan2(y - eyes.y, across) * 180 / Math.PI, yaw: across ? -Math.atan2(x - eyes.x, z - eyes.z) * 180 / Math.PI : 0 }
}
