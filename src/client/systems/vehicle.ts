// The vehicle that the player steers is the client's own before 1.20.60, and it tells the server where that goes.
import type { Client } from '../client.ts'
import { inByte, landed, moveVehicle, riderJump, row, vehicleMotion } from '../../protocol/codecs/vehicle.ts'
import type { Vec3 } from '../../protocol/packets.ts'
import type { Steered } from '../../state/player.ts'

/** What a boat on land has fallen since it came, without going anywhere, before 1.20.40: any speed that is told. */
const GATHERED: Vec3 = { x: 0, y: -1, z: 0 }
/** What it has to move, and how much its speed has to change, to be told; and to turn, by more than one byte. */
const MOVED = 0.01, FASTER = 0.2, TURNED = 360 / 256

const apart = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

const turnOf = (a: number, b: number): number => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))

/** Called after the player's step, before its input. */
export function createVehicle (client: Client): () => void {
  const { state: { player, globals, globals: { version: { vehiclesFirst, paddlesFirst } } } } = client
  let told: { entityId: bigint, velocity: Vec3, position?: Vec3, turn?: number[] } | undefined, rode: Steered | undefined

  const paddle = (times: Steered['paddles']) => {
    if (!times) return
    client.send('animate', row(player.entityId, 'right', times.right))
    client.send('animate', row(player.entityId, 'left', times.left))
  }

  const moves = ({ entityId, pitch, yaw, onGround, paddles }: Steered, position: Vec3, gathers = false) => {
    const last = told!, headYaw = paddles ? 0 : yaw, turn = [pitch, yaw, headYaw].map(inByte)
    if (last.position && apart(position, last.position) <= MOVED && !turn.some((angle, i) => turnOf(angle, last.turn![i]!) > TURNED)) return
    client.send('move_entity', moveVehicle(globals, entityId, { position, pitch, yaw, headYaw, onGround: onGround || gathers }))
    Object.assign(last, { position, turn })
  }

  return () => {
    const { steered } = player
    if (!steered) {
      // where the vehicles go first it has rowed before its rider gets off, and tells where that was from
      if (rode?.paddles && vehiclesFirst) {
        moves(rode, rode.position)
        paddle(rode.paddles)
      }
      rode = told = undefined
      paddle(player.paddles)
      return
    }
    const { entityId, paddles, leap } = steered, starts = told?.entityId !== entityId
    if (starts) told = { entityId, velocity: { x: 0, y: 0, z: 0 } }
    const last = told!
    rode = steered
    if (leap !== undefined) client.send('rider_jump', riderJump(leap))
    if (starts && vehiclesFirst) return
    const gathers = !last.position && steered.stood, velocity = gathers && !paddlesFirst ? GATHERED : steered.velocity
    if (steered.lands) client.send('entity_event', landed(globals, entityId))
    if (paddlesFirst) paddle(paddles)
    // until 1.20.30 a boat tells where it was, but how it has turned
    moves(steered, paddles && !paddlesFirst ? steered.before : steered.position, gathers === true)
    if (apart(velocity, last.velocity) > FASTER) {
      client.send('set_entity_motion', vehicleMotion(globals))
      last.velocity = velocity
    }
    if (!paddlesFirst) paddle(paddles)
  }
}
