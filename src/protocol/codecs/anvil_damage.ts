import type { PacketsOut } from '../packets.ts'

/** Until 1.26.30 the client says with each result how far the anvil is damaged. */
export const anvilDamage = (position: PacketsOut['anvil_damage']['position'], damage = 0): PacketsOut['anvil_damage'] => ({ damage, position })
