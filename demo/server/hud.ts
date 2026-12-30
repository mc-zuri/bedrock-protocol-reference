// What the page shows over the view: the hotbar, the bars and the effects.
import { OFFHAND, own, type Client, type HotbarSlot } from '../../src/index.ts'
import type { Hud } from '../shared/messages.ts'
import { itemView, title, type IconOf } from './items.ts'

const HOTBAR = Array.from({ length: 9 }, (_, slot) => own(slot as HotbarSlot))
/** Without the pictures of effects a name is enough: DamageResistance is Damage Resistance. */
const spaced = (name: string): string => title(name.replace(/([a-z])([A-Z])/g, '$1_$2'))

/** A boss of the game has the key of its name: entity.ender_dragon.name. One without a title is named as what it is. */
const bossName = (text: string, type = 'boss'): string => text ? text.replace(/^%?entity\.(\w+)\.name$/, (_, name: string) => title(name)) : title(type)

export function hudOf (client: Client, icons: IconOf): Hud {
  // not in the types of the registry
  const { effects: names } = client.state.world.registry as unknown as { effects: Record<number, { name: string } | undefined> }
  const { player, inventory, state } = client, { air, maxAir = 0, health, absorption, food, level, experience } = player
  return {
    hotbar: HOTBAR.map(place => itemView(client, icons, inventory.at(place))),
    offhand: itemView(client, icons, inventory.at(OFFHAND)),
    selected: player.selected,
    health, absorption, food, level, experience,
    air: air !== undefined && air < maxAir ? Math.max(0, air / maxAir) : undefined,
    effects: [...player.effects].map(([id, { amplifier, duration }]) => ({ name: spaced(names[id]?.name ?? `Effect ${id}`), level: amplifier + 1, seconds: Math.ceil(duration / 20) })),
    bosses: [...state.bosses].map(([id, { title: text, progress, color, overlay }]) => ({ name: bossName(text, state.entities.values().find(({ uniqueId }) => uniqueId === id)?.type), progress, color, parts: Number(/\d+$/.exec(overlay)?.[0] ?? 1) })),
    gameMode: String(state.player.gameMode),
    dead: player.isDead
  }
}
