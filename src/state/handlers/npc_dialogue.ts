import { dialogueOf } from '../npc.ts'
import type { Handler } from './handler.ts'

/** An NPC speaks, or stops: the client tells the server both, which then runs the commands for it. */
export const npcDialogue: Handler<'npc_dialogue'> = ({ entities, forms, globals }, { entity_id: id, action_type: action, dialogue: text, npc_name: name, screen_name: scene, action_json: actions }) => {
  if (forms.npc) forms.spoken.push({ ...forms.npc, does: 'close' })
  forms.npc = undefined
  if (action !== 'open') return
  const uniqueId = BigInt.asIntN(64, id.valueOf())
  for (const [entityId, entity] of entities) {
    if (entity.uniqueId !== uniqueId) continue
    forms.npc = dialogueOf(entityId, entity, { name, text, scene, actions }, globals.registry.language)
    forms.spoken.push({ entityId, scene, does: 'open' })
  }
}
