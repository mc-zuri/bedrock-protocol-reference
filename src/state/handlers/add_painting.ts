import type { Handler } from './handler.ts'

/** The sizes in blocks of those that are not of one. */
const SIZES: ReadonlyArray<readonly [width: number, height: number, titles: RegExp]> = [
  [2, 1, /^(Pool|Courbet|Sea|Sunset|Creebet)$/], [1, 2, /^(Wanderer|Graham|prairie_ride)$/],
  [2, 2, /^(Match|Bust|Stage|Void|SkullAndRoses|Wither|Earth|Wind|Fire|Water|baroque|humble)$/], [4, 2, /^(Fighters|changing|finding|lowmist|passage)$/],
  [3, 3, /^(bouquet|cavebird|cotan|endboss|fern|owlemons|sunflowers|tides|dennis)$/], [3, 4, /^(backyard|pond)$/],
  [4, 3, /^(Skeleton|DonkeyKong)$/], [4, 4, /^(Pointer|Pigscene|BurningSkull|orb|unpacked)$/]
]
/** Half of how thick it is. */
const THICK = 1 / 32

/** A painting: its position is its middle. */
export const addPainting: Handler<'add_painting'> = ({ entities }, { entity_id_self: uniqueId, runtime_entity_id: id, coordinates: { x, y, z }, direction, title }) => {
  const [width, height] = SIZES.find(([, , titles]) => titles.test(title)) ?? [1, 1], position = { x, y, z }
  // to the south and the north, or to the west and the east
  const [halfX, halfZ] = direction % 2 ? [THICK, width / 2] : [width / 2, THICK]
  entities.set(BigInt(id), {
    type: 'minecraft:painting', uniqueId, position, start: position, rotation: { pitch: 0, yaw: 0, headYaw: 0 }, velocity: { x: 0, y: 0, z: 0 },
    onGround: false, attributes: new Map(), metadata: new Map(), box: [-halfX, -height / 2, -halfZ, halfX, height / 2, halfZ]
  })
}
