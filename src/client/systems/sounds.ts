// The sounds of its own falling and splashing that the client says until 1.20.15.
import type { Client } from '../client.ts'
import { playerSound, type PlayerSound } from '../../protocol/codecs/level_sound_event.ts'
import { BlockLayer } from '../../protocol/enums.ts'
import type { Vec3 } from '../../protocol/packets.ts'
import { EYE_HEIGHT } from '../../state/player.ts'

const MIDDLE = 0.9
/** The blocks of a fall that does not hurt yet. */
const SAFE = 3.001
const JUMP_BOOST = 8, SLOW_FALLING = 27
/** Where water counts, from the feet: not at the edges of the body. */
const ACROSS = [-0.299, 0.299], UP = [0.401, 1.399]

/** Rounded as the client does, which keeps the feet and not the eyes. */
const feet = (eyes: number): number => Math.fround(eyes - EYE_HEIGHT)

/** Called before the player moves; what it gives is called after. */
export function createSounds (client: Client): () => () => void {
  const { state: { player, globals: { version: { playerSounds: { falls, splashes, named }, protocol } } }, world } = client
  // until 1.20.0 the client looks for water where it has come to, and from then on where it starts from
  const looksAfter = protocol < 594
  let wet = false

  const say = (sound: PlayerSound, { x, y, z }: Vec3, up: number, data: number) => { client.send('level_sound_event', playerSound(sound, { x, y: Math.fround(feet(y) + up), z }, data, named)) }
  const inWater = ({ x, y, z }: Vec3): boolean => ACROSS.some(dx => ACROSS.some(dz => UP.some(dy => {
    const at = { x: Math.floor(x + dx), y: Math.floor(feet(y) + dy), z: Math.floor(z + dz) }
    return [BlockLayer.Normal, BlockLayer.Liquid].some(layer => /^(flowing_)?water\b/.test(world.blockAt(at, layer) ?? ''))
  })))
  const splash = ({ x, y, z }: Vec3) => {
    const before = wet
    wet = inWater(player.position)
    if (wet && !before) say('Splash', player.position, MIDDLE, Math.trunc(Math.min(1, Math.sqrt(x ** 2 * 0.2 + y ** 2 + z ** 2 * 0.2) * 0.2) * 2 ** 24))
  }

  return () => {
    const { position: from, velocity, onGround, fallen } = player
    if (splashes && !looksAfter) splash(velocity)
    return () => {
      const { position: to } = player
      // what it has moved sideways, and not what it had: it also swims
      if (splashes && looksAfter) splash({ x: to.x - from.x, y: velocity.y, z: to.z - from.z })
      if (falls && player.onGround && !onGround && !player.teleported && !player.riding && !player.effects.has(SLOW_FALLING) && !inWater(to)) {
        const ground = { x: Math.floor(to.x), y: Math.floor(feet(to.y) - 0.2), z: Math.floor(to.z) }, block = world.runtimeIdAt(ground), name = world.blockAt(ground) ?? ''
        const safe = SAFE + (player.effects.get(JUMP_BOOST)?.amplifier ?? -1) + 1
        // what slows a fall down makes it silent, and only scaffolding does not
        if (block !== undefined && (fallen > 0 || name.startsWith('scaffolding'))) say(fallen + from.y - to.y > safe && !name.startsWith('slime') ? 'Fall' : 'Land', from, 0, block)
      }
    }
  }
}
