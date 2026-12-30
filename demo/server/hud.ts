// What the page shows over the view: the hotbar, the bars and the effects.
import { OFFHAND, own, type Client, type HotbarSlot } from '../../src/index.ts'
import type { Hud } from '../shared/messages.ts'
import { itemView, title, type IconOf } from './items.ts'

const HOTBAR = Array.from({ length: 9 }, (_, slot) => own(slot as HotbarSlot))
/** By their numbers, from 1. Those of the registry are Java's, which are others from 24 on. */
const EFFECTS = ['speed', 'slowness', 'haste', 'mining_fatigue', 'strength', 'instant_health', 'instant_damage', 'jump_boost', 'nausea', 'regeneration', 'resistance', 'fire_resistance', 'water_breathing', 'invisibility', 'blindness', 'night_vision', 'hunger', 'weakness', 'poison', 'wither', 'health_boost', 'absorption', 'saturation', 'levitation', 'fatal_poison', 'conduit_power', 'slow_falling', 'bad_omen', 'village_hero', 'darkness', 'trial_omen', 'wind_charged', 'weaving', 'oozing', 'infested', 'raid_omen', 'breath_of_the_nautilus', 'freezing']

/** A boss of the game has the key of its name: entity.ender_dragon.name. One without a title is named as what it is. */
const bossName = (text: string, type = 'boss'): string => text ? text.replace(/^%?entity\.(\w+)\.name$/, (_, name: string) => title(name)) : title(type)

export function hudOf (client: Client, icons: IconOf): Hud {
  const { player, inventory, state } = client, { air, maxAir = 0, health, absorption, food, level, experience } = player
  return {
    hotbar: HOTBAR.map(place => itemView(client, icons, inventory.at(place))),
    offhand: itemView(client, icons, inventory.at(OFFHAND)),
    selected: player.selected,
    health, absorption, food, level, experience,
    air: air !== undefined && air < maxAir ? Math.max(0, air / maxAir) : undefined,
    effects: [...player.effects].map(([id, { amplifier, duration }]) => ({ name: title(EFFECTS[id - 1] ?? `effect_${id}`), level: amplifier + 1, seconds: Math.ceil(duration / 20) })),
    bosses: [...state.bosses].map(([id, { title: text, progress, color, overlay }]) => ({ name: bossName(text, state.entities.values().find(({ uniqueId }) => uniqueId === id)?.type), progress, color, parts: Number(/\d+$/.exec(overlay)?.[0] ?? 1) })),
    gameMode: String(state.player.gameMode),
    dead: player.isDead,
    credits: player.seesCredits
  }
}
