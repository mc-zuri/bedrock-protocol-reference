// The particles that the server does not name: those of a broken block, of an explosion, of a fish at the hook, and what a dragon breathes.
import { directionOf } from './look.ts'
import { isBlockFace } from '../protocol/enums.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { PacketIn } from '../protocol/wire.ts'
import type { ClientState } from '../state/state.ts'

export interface Particle { name: string, position: Vec3, block?: string, entityId?: bigint }

const EXPLODES = 'minecraft:huge_explosion_emitter'
const AT_HOOK: Readonly<Record<string, string>> = { fish_hook_bubble: 'minecraft:basic_bubble_particle_manual', fish_hook_tease: 'minecraft:basic_bubble_particle_manual', fish_hook_hook: 'minecraft:water_splash_particle_manual' }
/** From the middle of a block to a little before its side. */
const SIDE = 0.55

export function particleOf ({ world, entities }: ClientState, { name, params }: PacketIn): Particle | undefined {
  if (name === 'entity_event') {
    const entityId = BigInt(params.runtime_entity_id), dragon = params.event_id === 'dragon_puke' ? entities.get(entityId) : undefined
    if (dragon) return { name: 'minecraft:dragon_breath_fire', position: { ...dragon.position }, entityId }
    const particle = AT_HOOK[params.event_id], hook = particle ? entities.get(entityId) : undefined
    return particle && hook ? { name: particle, position: { ...hook.position } } : undefined
  }
  if (name !== 'level_event') return undefined
  const { event, position, data } = params
  if (event === 'particle_explosion') return { name: EXPLODES, position }
  const isHit = event === 'particle_punch_block'
  if (!isHit && event !== 'particle_destroy') return undefined
  // the side that is hit is in the highest byte
  const face = data >>> 24, block = world.registry.blockStatesByStateId[isHit ? data & 0xffffff : data]?.name
  if (!block) return undefined
  if (!isHit) return { name: 'minecraft:block_destruct', position, block }
  const out = isBlockFace(face) ? directionOf(face) : { x: 0, y: 0, z: 0 }
  return { name: 'minecraft:block_destruct', position: { x: position.x + out.x * SIDE, y: position.y + out.y * SIDE, z: position.z + out.z * SIDE }, block }
}
