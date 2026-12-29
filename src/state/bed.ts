// A player in a bed: where it lies, and where it stands up.
import type { Vec3 } from '../protocol/packets.ts'
import { EYE_HEIGHT } from './player.ts'
import type { ClientState } from './state.ts'
import { blockName, blockState, isSolid, runtimeIdAt, type WorldState } from './world.ts'

const f = Math.fround
/** Above the bottom of the bed, and above the floor beside it. */
const LIES = 0.90625, STANDS = f(0.1)
/** What damages who stands in it or on it. */
const DANGERS = /^(flowing_)?(lava|fire|soul_fire|cactus|magma|sweet_berry_bush|campfire|soul_campfire|wither_rose)$/
/** The cells around the head of a bed to the south, in the order in which they are tried, x and z; the last two are on the bed. */
const AROUND = [[1, 0], [1, 1], [1, 2], [0, 2], [-1, 2], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [0, 0], [0, 1]] as const, ON_BED = 10
/** From the foot to the head, by the `direction` of the bed. */
const TO_HEAD = [[0, 1], [-1, 0], [0, -1], [1, 0]] as const

function nameAt (world: WorldState, at: Vec3): string {
  const id = runtimeIdAt(world, at)
  return id === undefined ? 'air' : blockName(world, id).replace(/\[.*/, '')
}

const isBed = (name: string): boolean => name === 'bed'
const isAir = (name: string): boolean => name === 'air'
const holds = (world: WorldState, at: Vec3): boolean => { const id = runtimeIdAt(world, at); return id !== undefined && isSolid(world, id) }

function hasRoom (world: WorldState, at: Vec3): boolean {
  const { x, y, z } = at, bed = isBed(nameAt(world, at)), up = (by: number) => nameAt(world, { x, y: y + by, z })
  return holds(world, { x, y: y - 1, z }) && (bed || !holds(world, at)) && isAir(up(1)) && (!bed || isAir(up(2)))
}

const isDangerous = (world: WorldState, { x, y, z }: Vec3): boolean => [y, y - 1].some(level => DANGERS.test(nameAt(world, { x, y: level, z })))

/** The cell in which a player gets up: on the side of the bed that it came from, and undefined where there is none. */
export function besideBed ({ world, player: { metadata }, globals }: ClientState, bed: Vec3): Vec3 | undefined {
  const id = runtimeIdAt(world, bed)
  if (id === undefined || !isBed(nameAt(world, bed))) return undefined
  const { states } = blockState(world, id), direction = Number(states['direction']?.value) & 3, [dx, dz] = TO_HEAD[direction]!
  const head = states['head_piece_bit']?.value ? bed : { x: bed.x + dx, y: bed.y, z: bed.z + dz }
  if (globals.registry.version['<'](ROUND_THE_HEAD)) return besideOldBed(world, head, dx, dz)
  const from = metadata.get('bed_enter_position') as Vec3 | undefined
  // how far to the other side of the bed the player was
  const over = from ? (from.x - head.x - 0.5) * dz - (from.z - head.z - 0.5) * dx : 0
  const cells = AROUND.map(([x, z], i) => {
    const side = over > 0 ? -x : x
    return { x: head.x - side * dz - z * dx, y: head.y + (i < ON_BED ? 0 : 1), z: head.z + side * dx - z * dz }
  }).filter(cell => hasRoom(world, cell))
  return cells.find(cell => !isDangerous(world, cell)) ?? cells[0]
}

const ROUND_THE_HEAD = '1.17.10'

/** Before that it was the first free cell of the nine around the head, and then around the foot. */
function besideOldBed (world: WorldState, head: Vec3, dx: number, dz: number): Vec3 | undefined {
  const cells = [head, { ...head, x: head.x - dx, z: head.z - dz }].flatMap(({ x, y, z }) => [-1, 0, 1].flatMap(east => [-1, 0, 1].map(south => ({ x: x + east, y, z: z + south }))))
  return cells.find(cell => hasRoom(world, cell) && !isBed(nameAt(world, cell)))
}

/** The server has the player in a bed: it lies there, and says so. */
export function lieDown ({ player }: ClientState, bed: Vec3): void {
  player.bed = bed
  player.position = { x: bed.x + 0.5, y: f(bed.y + LIES), z: bed.z + 0.5 }
  player.velocity = { x: 0, y: 0, z: 0 }
  player.sleeps++
  player.asleep = true
  player.sleepSays.push('start_sleeping')
}

/** The player says that it is up, and the camera is its own again. */
export function saysUp ({ player }: ClientState): void {
  player.sleepSays.push('stop_sleeping')
  player.cameraTurns.push(false)
}

/** Out of the bed. */
export function getUp (state: ClientState): void {
  const { player, player: { bed } } = state
  if (!bed) return
  const { x, y, z } = besideBed(state, bed) ?? { ...bed, y: bed.y + 1 }
  player.bed = undefined
  player.position = { x: x + 0.5, y: f(f(y + EYE_HEIGHT) + STANDS), z: z + 0.5 }
  player.velocity = { x: 0, y: 0, z: 0 }
  player.gotUp = true
}
