// What an NPC says, and the buttons under it.
import type { Entity } from './state.ts'
import { textIn, type Words } from './form-text.ts'

export interface NpcDialogue {
  /** Of the NPC, by its runtime id. */
  readonly entityId: bigint
  readonly name: string
  readonly text: string
  /** By this name the server knows it. */
  readonly scene: string
  readonly buttons: readonly string[]
}

/** The game has buttons, and commands for when it is opened and closed, in one list. */
const BUTTON = 0

/** Text parts come as JSON. */
const said = (raw: string, words: Words): string => textIn(raw.startsWith('{"rawtext"') ? JSON.parse(raw) : raw, words)

/** What the packet leaves empty is in the metadata of the NPC: its buttons as `url_tag`, its text as `interact_text`. */
export function dialogueOf (entityId: bigint, { metadata }: Pick<Entity, 'metadata'>, { name, text, scene, actions }: { name: string, text: string, scene: string, actions: string }, words: Words): NpcDialogue {
  const own = (key: string) => { const value = metadata.get(key); return typeof value === 'string' ? value : '' }
  const all = JSON.parse(actions || own('url_tag') || '[]') as Array<{ button_name: string, mode: number }>
  return { entityId, scene, name: said(name || own('nametag'), words), text: said(text || own('interact_text'), words), buttons: all.filter(({ mode }) => mode === BUTTON).map(action => said(action.button_name, words)) }
}
