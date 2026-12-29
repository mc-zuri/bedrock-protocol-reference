import { int, root } from '../../protocol/nbt.ts'
import type { Handler } from './handler.ts'

const PARTS = ['helmet', 'chestplate', 'leggings', 'boots'] as const

/** What the player wears has worn, or was repaired: `damage` is all that it has now, not what has come to it. */
export const playerArmorDamage: Handler<'player_armor_damage'> = ({ inventory }, packet) => {
  for (const [slot, part] of PARTS.entries()) {
    const at = `armor ${slot}`, item = inventory.slots.get(at), damage = packet.entries ? packet.entries.find(({ armor_slot: name }) => name === part)?.damage : packet[`${part}_damage`]
    if (item && damage !== undefined) inventory.apply([[at, { ...item, nbt: root({ ...item.nbt?.value, Damage: int(damage) }) }]])
  }
}
