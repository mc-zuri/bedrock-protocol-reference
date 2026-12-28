// Server-driven UI forms (@minecraft/server-ui ActionFormData, MessageFormData, ModalFormData).
import type { ScriptScreen } from '../protocol/codecs/data_driven_ui.ts'

export interface ActionFormButton {
  text: string
  image?: { type: string, data: string } | undefined
}

export type ModalFormField =
  | { type: 'label', text: string }
  | { type: 'header', text: string }
  | { type: 'divider' }
  | { type: 'toggle', text: string, default?: boolean }
  | { type: 'slider', text: string, min: number, max: number, step?: number, default?: number }
  | { type: 'step_slider', text: string, steps: string[], default?: number }
  | { type: 'dropdown', text: string, options: string[], default?: number }
  | { type: 'input', text: string, placeholder?: string, default?: string }

export type FormPayload =
  | { type: 'form', title: string, content: string, buttons: ActionFormButton[] }
  | { type: 'modal', title: string, content: string, button1: string, button2: string }
  | { type: 'custom_form', title: string, content: ModalFormField[] }

export interface OpenForm {
  id: number
  raw: string
  payload: FormPayload
}

export interface FormsState {
  /** Currently open form, or undefined if closed/answered. */
  current?: OpenForm | undefined
  /** Forms that the client has to answer by itself: it has another one open, or the server has closed it. */
  owed: Array<{ id: number, reason: 'busy' | 'closed' }>
  /** The screen that a script shows, from 1.26.10, and those that the server has closed since the last tick. */
  script?: ScriptScreen | undefined
  gone: Array<ScriptScreen & { /** The player has left the server. */ left?: boolean }>
  /** How often what they show has been written, by its name. */
  counts: Map<string, number>
  /** Every form received during the session (in arrival order). */
  history: OpenForm[]
}

export const createForms = (): FormsState => ({ history: [], owed: [], gone: [], counts: new Map() })

/** Parses the JSON body of a modal_form_request into a typed FormPayload. */
export function parseForm (id: number, raw: string): OpenForm {
  const parsed = JSON.parse(raw) as Record<string, unknown>
  const type = parsed['type']
  const title = typeof parsed['title'] === 'string' ? parsed['title'] : ''
  if (type === 'form') {
    const content = typeof parsed['content'] === 'string' ? parsed['content'] : ''
    const buttons = Array.isArray(parsed['buttons'])
      ? parsed['buttons'] as ActionFormButton[]
      : Array.isArray(parsed['elements'])
        ? (parsed['elements'] as Array<Record<string, unknown>>).filter(e => e['type'] === 'button').map(e => ({ text: String(e['text']), ...(e['image'] ? { image: e['image'] as { type: string, data: string } } : {}) }))
        : []
    return { id, raw, payload: { type: 'form', title, content, buttons } }
  }
  if (type === 'modal') {
    const content = typeof parsed['content'] === 'string' ? parsed['content'] : ''
    const button1 = typeof parsed['button1'] === 'string' ? parsed['button1'] : ''
    const button2 = typeof parsed['button2'] === 'string' ? parsed['button2'] : ''
    return { id, raw, payload: { type: 'modal', title, content, button1, button2 } }
  }
  if (type === 'custom_form') {
    const content = Array.isArray(parsed['content']) ? parsed['content'] as ModalFormField[] : []
    return { id, raw, payload: { type: 'custom_form', title, content } }
  }
  throw new Error(`Unknown modal form type: ${String(type)}`)
}
