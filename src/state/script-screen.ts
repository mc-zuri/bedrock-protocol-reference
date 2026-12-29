// What a screen of a script shows: the server writes it, value by value, to a data store.
import type { PacketsIn } from '../protocol/packets.ts'
import type { ScriptScreen } from '../protocol/codecs/data_driven_ui.ts'

type Update = NonNullable<PacketsIn['clientbound_data_store']['updates']>[number]
export type ScriptValue = string | number | boolean
/** By their whole names, such as "minecraft.message_box_data_12.button1.label". */
export type ScriptValues = Map<string, ScriptValue>

export type ScriptElement =
  | { type: 'header' | 'label' | 'button', text: string }
  | { type: 'divider' | 'spacer' }
  | { type: 'toggle', text: string, value: boolean }
  | { type: 'slider', text: string, value: number, min: number, max: number, step: number }
  | { type: 'dropdown', text: string, /** The place of what is chosen in `options`, from 0. */ value: number, options: string[] }
  | { type: 'input', text: string, value: string }

export interface ScriptView {
  title: string
  body: string
  elements: ScriptElement[]
  /** The names of the buttons among them, in their order. */
  buttons: string[]
}

type Raw = { type: string, value?: unknown }
/** Until 1.26.60 a screen comes as a whole, with its values in maps: a number in one is a place in a list. */
export function write (values: ScriptValues, name: string, { type, value }: Raw): void {
  if (type === 'map') for (const { key, value: inner } of value as Array<{ key: string, value: Raw }>) write(values, /^\d+$/.test(key) ? `${name}[${key}]` : `${name}.${key}`, inner)
  else if (typeof value === 'string' || typeof value === 'boolean') values.set(name, value)
  else if (value !== undefined) values.set(name, Number(value))
}

/** All that is under a name. */
export function erase (values: ScriptValues, name: string): void {
  for (const key of values.keys()) if (key === name || key.startsWith(`${name}.`) || key.startsWith(`${name}[`)) values.delete(key)
}

export const applyUpdate = (values: ScriptValues, name: string, { data, new_value: whole, path }: Partial<Pick<Update, 'data' | 'new_value' | 'path'>>): void => {
  if (path && data !== undefined) values.set(`${name}.${path}`, data as ScriptValue)
  if (!whole) return
  erase(values, name)
  write(values, name, whole as Raw)
}

const BOX_BUTTONS = ['button1', 'button2', 'button3']
const KINDS = ['header', 'label', 'divider', 'spacer', 'textfield', 'toggle', 'slider', 'dropdown', 'button'] as const

/** `words` puts in the texts of the game. */
export function viewOf ({ data, kind }: ScriptScreen, values: ScriptValues, words: (raw: string) => string): ScriptView {
  const at = (path: string) => values.get(`minecraft.${data}.${path}`), number = (path: string) => Number(at(path) ?? 0), text = (path: string) => words(String(at(path) ?? ''))
  const view: ScriptView = { title: text('title'), body: text('body'), elements: [], buttons: [] }
  /** From 1.26.70 a list is JSON. */
  const itemsOf = (path: string) => {
    const whole = at(path)
    if (typeof whole === 'string') return JSON.parse(whole) as Array<{ label: string, value: number }>
    return Array.from({ length: number(`${path}.length`) }, (_, i) => ({ label: String(at(`${path}[${i}].label`)), value: number(`${path}[${i}].value`) }))
  }
  const button = (name: string) => {
    view.elements.push({ type: 'button', text: text(`${name}.label`) })
    view.buttons.push(name)
  }
  if (kind === 'message_box') for (const name of BOX_BUTTONS) if (at(`${name}.visible`)) button(name)
  for (let i = 0; i < number('layout.length'); i++) {
    const own = `layout[${i}]`, type = KINDS.find(name => at(`${own}.${name}_visible`)), label = () => text(`${own}.label`), value = () => number(`${own}.value`)
    if (at(`${own}.visible`) === false) continue
    switch (type) {
      case undefined: break
      case 'button': button(own); break
      case 'divider': case 'spacer': view.elements.push({ type }); break
      case 'header': case 'label': view.elements.push({ type, text: text(`${own}.text`) }); break
      case 'textfield': view.elements.push({ type: 'input', text: label(), value: text(`${own}.text`) }); break
      case 'toggle': view.elements.push({ type, text: label(), value: at(`${own}.toggled`) === true }); break
      case 'slider': view.elements.push({ type, text: label(), value: value(), min: number(`${own}.minValue`), max: number(`${own}.maxValue`), step: number(`${own}.step`) }); break
      case 'dropdown': {
        const items = itemsOf(`${own}.items`)
        view.elements.push({ type, text: label(), value: Math.max(0, items.findIndex(item => item.value === value())), options: items.map(item => words(item.label)) })
      }
    }
  }
  return view
}
