// The names of the enchantments, by the ids of the protocol.
import { compoundsIn, numberIn, type Tagged } from '../../src/protocol/nbt.ts'

const NAMES = [
  'Protection', 'Fire Protection', 'Feather Falling', 'Blast Protection', 'Projectile Protection', 'Thorns', 'Respiration', 'Depth Strider', 'Aqua Affinity', 'Sharpness',
  'Smite', 'Bane of Arthropods', 'Knockback', 'Fire Aspect', 'Looting', 'Efficiency', 'Silk Touch', 'Unbreaking', 'Fortune', 'Power',
  'Punch', 'Flame', 'Infinity', 'Luck of the Sea', 'Lure', 'Frost Walker', 'Mending', 'Curse of Binding', 'Curse of Vanishing', 'Impaling',
  'Riptide', 'Loyalty', 'Channeling', 'Multishot', 'Piercing', 'Quick Charge', 'Soul Speed', 'Swift Sneak', 'Wind Burst', 'Density', 'Breach', 'Lunge'
]
/** They have one level only, which is not said. */
const SINGLE = new Set([8, 16, 21, 22, 26, 27, 28, 32, 33])
const LEVELS = ['', 'I', 'II', 'III', 'IV', 'V']

export const enchantmentName = ({ id, level }: { id: number, level: number }): string => `${NAMES[id] ?? `Enchantment ${id}`}${SINGLE.has(id) && level === 1 ? '' : ` ${LEVELS[level] ?? level}`}`

export const enchantmentsOf = (tags: Tagged): string[] => compoundsIn(tags['ench']).map(({ id, lvl }) => enchantmentName({ id: numberIn(id) ?? -1, level: numberIn(lvl) ?? 0 }))
