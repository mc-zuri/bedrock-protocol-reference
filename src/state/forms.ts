// Server-driven UI forms (@minecraft/server-ui ActionFormData, MessageFormData, ModalFormData).
import type { ScriptScreen } from '../protocol/codecs/data_driven_ui.ts'
import type { NpcAnswer } from '../protocol/codecs/npc_request.ts'
import { textIn, type Words } from './form-text.ts'
import type { NpcDialogue } from './npc.ts'
import type { ScriptValues } from './script-screen.ts'

export interface FormImage { /** "path" is a texture of a pack, "url" one from the web. */ type: string, data: string }
export interface ActionFormButton {
  text: string
  image?: FormImage | undefined
}
export type ActionFormElement = { type: 'header' | 'label', text: string } | { type: 'divider' } | { type: 'button' } & ActionFormButton

export type ModalFormField =
  | { type: 'label', text: string }
  | { type: 'header', text: string }
  | { type: 'divider' }
  | { text: string, tooltip?: string } & (
    | { type: 'toggle', default?: boolean }
    | { type: 'slider', min: number, max: number, step?: number, default?: number }
    | { type: 'step_slider', steps: string[], default?: number }
    | { type: 'dropdown', options: string[], default?: number }
    | { type: 'input', placeholder?: string, default?: string })

export type FormPayload =
  | { type: 'form', title: string, content: string, /** All that is under the content, in its order. */ elements: ActionFormElement[], buttons: ActionFormButton[] }
  | { type: 'modal', title: string, content: string, button1: string, button2: string }
  | { type: 'custom_form', title: string, content: ModalFormField[], /** On the button that sends it, when it is not the usual one. */ submit?: string, icon?: FormImage }

export interface OpenForm {
  id: number
  raw: string
  payload: FormPayload
}

export interface FormsState {
  /** Currently open form, or undefined if closed/answered. */
  current?: OpenForm | undefined
  /** The page of the server in the settings. */
  settings?: OpenForm | undefined
  /** Forms that the client has to answer by itself: it has another one open, or the server has closed it. */
  owed: Array<{ id: number, reason: 'busy' | 'closed' }>
  /** The screen that a script shows, from 1.26.10, and those that the server has closed since the last tick. */
  script?: ScriptScreen | undefined
  gone: Array<ScriptScreen & { /** The player has left the server. */ left?: boolean }>
  /** What an NPC says, and what the server has to know of that since the last tick. */
  npc?: NpcDialogue | undefined
  spoken: NpcAnswer[]
  /** How often what they show has been written, by its name. */
  counts: Map<string, number>
  /** And what is written there. */
  values: ScriptValues
  /** Every form received during the session (in arrival order). */
  history: OpenForm[]
}

export const createForms = (): FormsState => ({ history: [], owed: [], gone: [], spoken: [], counts: new Map(), values: new Map() })

type Raw = Record<string, unknown>
const listIn = (raw: unknown): Raw[] => Array.isArray(raw) ? raw as Raw[] : []

/** Parses the JSON body of a modal_form_request into a typed FormPayload. */
export function parseForm (id: number, raw: string, words: Words = {}): OpenForm {
  const parsed = JSON.parse(raw) as Raw, { type, content, submit, icon } = parsed, text = (from: unknown) => textIn(from, words)
  const title = text(parsed['title'])
  if (type === 'form') {
    const elements = [...listIn(parsed['buttons']).map(button => ({ ...button, type: 'button' })), ...listIn(parsed['elements'])].map(element => elementIn(element, text))
    return { id, raw, payload: { type, title, content: text(content), elements, buttons: elements.flatMap(({ type, ...button }) => type === 'button' ? [button as ActionFormButton] : []) } }
  }
  if (type === 'modal') return { id, raw, payload: { type, title, content: text(content), button1: text(parsed['button1']), button2: text(parsed['button2']) } }
  if (type === 'custom_form') return { id, raw, payload: { type, title, content: listIn(content).map(field => fieldIn(field, text)), ...(submit ? { submit: text(submit) } : {}), ...(icon ? { icon: icon as FormImage } : {}) } }
  throw new Error(`Unknown modal form type: ${String(type)}`)
}

function elementIn ({ type, text: said, image }: Raw, text: (from: unknown) => string): ActionFormElement {
  if (type === 'divider') return { type }
  return { type, text: text(said), ...(image ? { image } : {}) } as ActionFormElement
}

/** Every text of a field, and the rest as it is. */
function fieldIn (field: Raw, text: (from: unknown) => string): ModalFormField {
  if (field['type'] === 'divider') return { type: 'divider' }
  const read: Raw = { ...field, text: text(field['text']) }
  for (const key of ['placeholder', 'tooltip']) if (key in field) read[key] = text(field[key])
  if (field['type'] === 'input' && 'default' in field) read['default'] = text(field['default'])
  for (const key of ['options', 'steps']) if (key in field) read[key] = listIn(field[key]).map(text)
  return read as unknown as ModalFormField
}
