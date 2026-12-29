// The form or the dialogue in front of the player, in words, and the answers to it.
import { ActionError, type Client, type ModalValue } from '../../../src/index.ts'

const button = (text: string) => `[${text.replaceAll('\n', ' ')}]`

/** Undefined when none is open. */
export function formText ({ forms: { current, script, npc } }: Client): string | undefined {
  if (current?.kind === 'action') return [current.title, current.content, ...current.buttons.map(({ text }) => button(text))].filter(Boolean).join('\n')
  if (current?.kind === 'message') return [current.title, current.content, button(current.button1), button(current.button2)].join('\n')
  if (current) return [current.title, 'Fields to fill in:', ...current.fields.map(field => JSON.stringify(field))].join('\n')
  if (script) return [script.title, script.body, ...script.elements.map(element => element.type === 'button' ? button(element.text) : JSON.stringify(element))].filter(Boolean).join('\n')
  return npc && [`${npc.name} says: ${npc.text}`, ...npc.buttons.map(button)].join('\n')
}

export function answer ({ forms: { current, script, npc } }: Client, { button: pressed, values }: { button?: string | undefined, values?: Record<string, ModalValue> | undefined }): string {
  const open = current ?? script ?? npc
  if (!open) throw new ActionError('not_possible', 'No form is open')
  if (current?.kind === 'modal' && values) current.submit(values)
  else if (pressed === undefined) {
    if ('cancel' in open) open.cancel()
    else open.close()
    return 'Closed without an answer'
  } else if (open === current && current.kind === 'message') current.choose(pressed)
  else if (open === current && current.kind === 'modal') throw new ActionError('not_possible', 'This form takes values, by the texts of its fields')
  else (open as { select: (button: string) => void }).select(pressed)
  return 'Answered'
}
