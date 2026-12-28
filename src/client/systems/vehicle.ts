// The vehicle that the player steers is the client's own before 1.20.60, and it tells the server where that goes.
import type { Client } from '../client.ts'
import { inByte, moveVehicle, riderJump, row, vehicleMotion } from '../../protocol/codecs/vehicle.ts'
import type { Vec3 } from '../../protocol/packets.ts'
import type { Steered } from '../../state/player.ts'

/** What it has to move, and how much its speed has to change, to be told. */
const MOVED = 0.01, FASTER = 0.2

const apart = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** Called after the player's step, before its input. */
export function createVehicle (client: Client): () => void {
  const { state: { player, globals, globals: { version: { vehiclesFirst, paddlesFirst } } } } = client
  let told: { entityId: bigint, velocity: Vec3, position?: Vec3, turn?: string } | undefined, rowed: Steered['paddles']

  const paddle = (times: Steered['paddles']) => {
    if (!times) return
    client.send('animate', row(player.entityId, 'right', times.right))
    client.send('animate', row(player.entityId, 'left', times.left))
  }

  return () => {
    const { steered } = player
    if (!steered) {
      // where the vehicles go first it has rowed before its rider gets off
      if (vehiclesFirst) paddle(rowed)
      rowed = told = undefined
      return
    }
    const { entityId, paddles, velocity, leap } = steered, starts = told?.entityId !== entityId
    if (starts) told = { entityId, velocity: { x: 0, y: 0, z: 0 } }
    const last = told!
    rowed = paddles
    if (leap !== undefined) client.send('rider_jump', riderJump(leap))
    if (starts && vehiclesFirst) return
    if (paddlesFirst) paddle(paddles)
    // until 1.20.30 a boat tells it before it goes
    const { position, pitch, yaw } = paddles && !paddlesFirst ? steered.before : steered, headYaw = paddles ? 0 : yaw, turn = [pitch, yaw, headYaw].map(inByte).join()
    if (!last.position || apart(position, last.position) > MOVED || turn !== last.turn) {
      client.send('move_entity', moveVehicle(globals, entityId, { position, pitch, yaw, headYaw, onGround: steered.onGround }))
      Object.assign(last, { position, turn })
    }
    if (apart(velocity, last.velocity) > FASTER) {
      client.send('set_entity_motion', vehicleMotion(globals))
      last.velocity = velocity
    }
    if (!paddlesFirst) paddle(paddles)
  }
}
