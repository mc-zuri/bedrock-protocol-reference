import type { Handler } from './handler.ts'

/** What the server lets the player do, over what the game mode does. Only the layer 'base' is of the player itself. */
export const updateAbilities: Handler<'update_abilities'> = ({ player }, { entity_unique_id: id, abilities }) => {
  if (String(id) !== String(player.uniqueId)) return
  const base = abilities.find(({ type }) => type === 'base')
  if (!base) return
  const { allowed, enabled } = base
  if (allowed.flying) player.abilities.flying = enabled.flying
  if (allowed.may_fly) player.abilities.mayFly = enabled.may_fly
  if (allowed.no_clip) player.abilities.noClip = enabled.no_clip
  if (allowed.instant_build) player.abilities.instantBuild = enabled.instant_build
  player.abilities.flySpeed = base.fly_speed
  player.abilities.verticalFlySpeed = base.vertical_fly_speed
}
