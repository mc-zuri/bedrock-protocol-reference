// What the models show of the player and of the others: how they move, what they hold and what they wear.
import type { Client, Entity, Equipment } from '../../src/index.ts'
import type { Body } from '../shared/messages.ts'

const WORN = ['head', 'chest', 'legs', 'feet'] as const

function dressed (flags: string[], equipment: Equipment = {}): Body {
  const { mainhand, offhand } = equipment, armor = Object.fromEntries(WORN.flatMap(slot => { const item = equipment[slot]; return item ? [[slot, item.name]] : [] }))
  return { flags, ...(mainhand && { held: mainhand.name }), ...(offhand && { offhand: offhand.name }), ...(Object.keys(armor).length && { armor }) }
}

/** The player as the client moves it: the server says the same some ticks later. */
export function ownBody ({ player: { equipment }, state: { player } }: Client): Body {
  const { sneaking, sprinting, swimming, crawling, gliding } = player.flags
  const is = { sneaking, sprinting, swimming, crawling, gliding, riding: player.riding !== undefined, sleeping: player.bed !== undefined, action: player.using !== undefined }
  return dressed(Object.entries(is).flatMap(([name, set]) => set ? [name] : []), equipment)
}

export function bodyOf ({ metadata, equipment }: Entity): Body {
  const flags = [metadata.get('flags'), metadata.get('flags_extended')].flatMap(all => Object.entries(all ?? {}).flatMap(([name, set]) => set === true ? [name] : []))
  return dressed(flags, equipment)
}
