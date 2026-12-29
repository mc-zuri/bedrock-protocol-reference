// A player that walks on a floor, in a world without a server.
import type { GotoOptions } from '../../src/client/walking.ts'
import { BedrockPhysicsEngine } from '../../src/physics/bedrock.ts'
import type { Vec3 } from '../../src/protocol/packets.ts'
import { columnAt, setBlock } from '../../src/state/world.ts'
import { joined } from './fake.ts'

export const FLOOR = 100
/** Beside the player, `up` blocks over the floor. */
export const at = (x: number, z: number, up = 1): Vec3 => ({ x, y: FLOOR + up, z })

/** The player stands at 0 0 on a floor of stone, or on what `floor` gives. */
export function walking (version = '1.21.42', floor: (x: number, z: number) => string | undefined = () => 'stone', physics = new BedrockPhysicsEngine()) {
  const game = joined(version, { physics }), { connection, clock, client } = game, { state, state: { world, globals: { registry } } } = client
  const id = (name: string) => registry.blocksByName[name]!.defaultState!
  const putId = ({ x, y, z }: Vec3, runtimeId: number) => { setBlock(world, { x, y, z }, runtimeId) }, put = (position: Vec3, name: string) => { putId(position, id(name)) }
  for (let x = -1; x < 2; x++) for (let z = -1; z < 2; z++) columnAt(world, x, z)
  for (let x = -16; x < 32; x++) for (let z = -16; z < 32; z++) { const name = floor(x, z); if (name) put(at(x, z, 0), name) }
  physics.reset({ position: { x: 0.5, y: FLOOR + 1, z: 0.5 }, velocity: { x: 0, y: 0, z: 0 }, onGround: true, collidedVertically: true, collidedHorizontally: false })
  connection.emit('spawn')
  /** Goes there, and gives the cell that the player is in then; `each` is called in every tick. */
  const go = async (to: Vec3, options?: GotoOptions, each: (tick: number) => void = () => {}) => {
    let ended = false
    const going = client.player.goto(to, options).finally(() => { ended = true })
    going.catch(() => {})
    for (let tick = 0; tick < 1500 && !ended; tick++) {
      each(tick)
      // what comes from a server is done before the next tick
      await new Promise(setImmediate)
      await clock.tick()
    }
    await going
    const { x, y, z } = client.player.position
    return [Math.floor(x), Math.round((y - FLOOR) * 100) / 100, Math.floor(z)]
  }
  const update = (position: Vec3, name: string) => { connection.receive('update_block', { position, block_runtime_id: id(name) }) }
  return { ...game, state, put, putId, go, update }
}
