// The forms and dialogues of the server for the page, and what the page answers.
import type { Client, FormHandle, ModalFormField, NpcTalk, ScriptForm } from '../../src/index.ts'
import type { FormAnswer, FormPart, FormView } from '../shared/messages.ts'

/** The address of a picture that a form names; undefined for one that the page has not got. */
export type PictureOf = (image: { type: string, data: string }) => string | undefined
type Open = { from: 'form' | 'settings', handle: FormHandle } | { from: 'npc', handle: NpcTalk } | { from: 'script', handle: ScriptForm }

/** What is in front of the player: a form is over the words of an NPC, and those are over the settings. */
function openIn ({ forms }: Client): Open | undefined {
  const { current, script, npc, settings } = forms
  if (current) return { from: 'form', handle: current }
  if (script) return { from: 'script', handle: script }
  if (npc) return { from: 'npc', handle: npc }
  return settings && { from: 'settings', handle: settings }
}

export function formView (client: Client, pictureOf: PictureOf): FormView | null {
  const open = openIn(client)
  if (!open) return null
  const picture = (image: { type: string, data: string } | undefined) => { const url = image && pictureOf(image); return url ? { picture: url } : {} }
  if (open.from === 'npc') {
    const { name, text, buttons } = open.handle
    return { key: `npc ${name} ${text}`, kind: 'npc', title: name, body: text, parts: buttons.map((label, press) => ({ type: 'button', text: label, press })) }
  }
  if (open.from === 'script') {
    const { id, kind, title, body, elements } = open.handle
    let press = 0
    return { key: `script ${id}`, kind: kind === 'message_box' ? 'message' : 'script', title, body, parts: elements.map((element): FormPart => {
      if (element.type === 'button') return { type: 'button', text: element.text, press: press++ }
      return 'value' in element ? { ...element, off: true } : element as FormPart
    }) }
  }
  const { from, handle } = open, { id, title } = handle, key = `${from} ${id}`
  if (handle.kind === 'action') {
    let press = 0
    return { key, kind: 'action', title, body: handle.content, parts: handle.elements.map((element): FormPart => element.type === 'button' ? { type: 'button', text: element.text, press: press++, ...picture(element.image) } : element) }
  }
  if (handle.kind === 'message') return { key, kind: 'message', title, body: handle.content, parts: [{ type: 'button', text: handle.button1, press: 0 }, { type: 'button', text: handle.button2, press: 1 }] }
  return { key, kind: 'modal', title, body: '', parts: handle.fields.map(partOf), submit: handle.submitText ?? 'Submit' }
}

function partOf (field: ModalFormField): FormPart {
  switch (field.type) {
    case 'divider': case 'header': case 'label': return field
    case 'toggle': return { ...field, value: field.default ?? false }
    case 'slider': return { ...field, step: field.step ?? 1, value: field.default ?? field.min }
    case 'input': return { ...field, value: field.default ?? '' }
    case 'dropdown': return { ...field, value: field.default ?? 0 }
    case 'step_slider': return { ...field, options: field.steps, value: field.default ?? 0 }
  }
}

/** Null closes it. An answer to one that has gone does nothing. */
export function answerForm (client: Client, key: string, answer: FormAnswer | null): void {
  const open = openIn(client)
  if (!open || formView(client, () => undefined)?.key !== key) return
  const { handle } = open
  if (!answer) {
    if ('cancel' in handle) handle.cancel()
    else handle.close()
  } else if ('press' in answer) {
    if ('select' in handle) handle.select(answer.press)
    else if (handle.kind === 'message') handle.choose(answer.press === 0 ? 1 : 2)
  } else if ('submit' in handle) handle.submit(answer.values)
}
