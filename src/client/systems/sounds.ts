// The sounds of its own falling and splashing that the client says until 1.20.15.
import type { Client } from '../client.ts'
import { playerSound, type PlayerSound } from '../../protocol/codecs/level_sound_event.ts'
import { BlockLayer } from '../../protocol/enums.ts'
import type { Vec3 } from '../../protocol/packets.ts'
import { isBoat, kindOf } from '../../physics/entities.ts'
import { EYE_HEIGHT } from '../../state/player.ts'

const f = Math.fround
const FIFTH = f(0.2)
/** The blocks of a fall that does not hurt yet: what is over 3 is rounded. */
const SAFE = 3.5
const JUMP_BOOST = 8, SLOW_FALLING = 27
/** Where water counts, from the feet: not at the edges of the body. */
const ACROSS = [-0.299, 0.299], UP = [0.401, 1.399]

/** Rounded as the client does, which keeps the feet and not the eyes. */
export const feet = (eyes: number): number => f(eyes - EYE_HEIGHT)

/** Called before the player moves; what it gives is called after. */
export function createSounds (client: Client): () => () => void {
  const { state: { player, globals: { version: { playerSounds: { falls, splashes, named }, protocol } } }, world } = client
  // until 1.20.0 the client looks for water where it has come to, and from then on where it starts from
  const looksAfter = protocol < 594
  let wet = false

  const say = (sound: PlayerSound, at: Vec3, data: number) => { client.send('level_sound_event', playerSound(sound, at, data, named)) }
  const inWater = (at: Vec3): boolean => ACROSS.some(dx => ACROSS.some(dz => UP.some(dy => {
    const cell = { x: Math.floor(at.x + dx), y: Math.floor(feet(at.y) + dy), z: Math.floor(at.z + dz) }
    return [BlockLayer.Normal, BlockLayer.Liquid].some(layer => /^(flowing_)?water\b/.test(world.blockAt(cell, layer) ?? ''))
  })))
  const splash = ({ x, y, z }: Vec3) => {
    const before = wet, ridden = player.riding && client.state.entities.get(player.riding.entityId)
    // who is in a boat is not in the water
    wet = !(ridden && isBoat(kindOf(ridden))) && inWater(player.position)
    if (wet && !before) say('Splash', player.middle, Math.trunc(Math.min(1, f(f(Math.sqrt(f(f(f(f(x * x) * FIFTH) + f(y * y)) + f(f(z * z) * FIFTH)))) * FIFTH)) * 2 ** 24))
  }

  return () => {
    const { position: from, velocity, onGround, fallen } = player
    if (splashes && !looksAfter) splash(velocity)
    return () => {
      const { position: to, enters } = player, pushed = player.teleported ? player.velocity : { x: 0, y: 0, z: 0 }
      // what it has moved sideways, and not what it had: it also swims
      if (splashes && looksAfter) splash(enters ?? { x: to.x - from.x + pushed.x, y: velocity.y + pushed.y, z: to.z - from.z + pushed.z })
      if (falls && player.onGround && !onGround && !player.teleported && !player.riding && !player.effects.has(SLOW_FALLING) && !inWater(to)) {
        const ground = { x: Math.floor(to.x), y: Math.floor(feet(to.y) - 0.01), z: Math.floor(to.z) }, block = world.runtimeIdAt(ground), name = world.blockAt(ground) ?? ''
        const safe = SAFE + (player.effects.get(JUMP_BOOST)?.amplifier ?? -1) + 1
        // what slows a fall down makes it silent, and only scaffolding does not
        if (block !== undefined && (fallen > 0 || name.startsWith('scaffolding'))) say(fallen + from.y - to.y > safe && !name.startsWith('slime') ? 'Fall' : 'Land', { ...from, y: feet(from.y) }, block)
      }
    }
  }
}
