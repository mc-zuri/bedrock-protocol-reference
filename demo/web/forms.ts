// The forms of the server: over the view, with their pictures and fields.
import type { FormPart, FormView } from '../shared/messages.ts'
import { $, socket } from './page.ts'
import { element } from './slots.ts'

let open: FormView | null = null
let onOpen = (): void => {}
type Value = string | number | boolean | null

export const isFormOpen = (): boolean => open !== null
export function whenFormOpened (does: () => void): void { onOpen = does }
export function closeForm (): void { if (open) socket.emit('answerForm', open.key, null) }

const COLORS: Record<string, string> = {
  0: '#000', 1: '#00a', 2: '#0a0', 3: '#0aa', 4: '#a00', 5: '#a0a', 6: '#fa0', 7: '#c6c6c6', 8: '#555', 9: '#55f', a: '#5f5', b: '#5ff', c: '#f55', d: '#f5f', e: '#ff5', f: '#fff', g: '#ddd605'
}
/** A text with the codes of the game for its colours: §c is red, §l bold, §o slanted, §r none. */
export function write<T extends HTMLElement> (into: T, text: string): T {
  let color = '', bold = false, slanted = false
  into.replaceChildren(...text.split(/(§.)/s).flatMap(part => {
    const code = /^§(.)$/s.exec(part)?.[1]
    if (code === undefined) {
      const span = element('span', '', part)
      Object.assign(span.style, { color, fontWeight: bold ? 'bold' : '', fontStyle: slanted ? 'italic' : '' })
      return part ? [span] : []
    }
    if (code === 'r') [color, bold, slanted] = ['', false, false]
    else if (code === 'l') bold = true
    else if (code === 'o') slanted = true
    else color = COLORS[code] ?? color
    return []
  }))
  return into
}

type Field = Extract<FormPart, { value: unknown }>
const isField = (part: FormPart): part is Field => 'value' in part

/** What is asked, and how its value is read. */
function input (part: Field): { shown: HTMLElement, read: () => Value } {
  const off = part.off ?? false
  switch (part.type) {
    case 'toggle': {
      const box = element('input')
      Object.assign(box, { type: 'checkbox', checked: part.value, disabled: off })
      return { shown: box, read: () => box.checked }
    }
    case 'input': {
      const box = element('input')
      Object.assign(box, { value: part.value, placeholder: part.placeholder ?? '', disabled: off, autocomplete: 'off' })
      return { shown: box, read: () => box.value }
    }
    case 'slider': {
      const all = element('span', 'slider'), box = element('input'), said = element('output', '', String(part.value))
      Object.assign(box, { type: 'range', min: String(part.min), max: String(part.max), step: String(part.step), disabled: off })
      box.valueAsNumber = part.value
      box.addEventListener('input', () => { said.textContent = box.value })
      all.append(box, said)
      return { shown: all, read: () => box.valueAsNumber }
    }
    case 'dropdown': case 'step_slider': {
      const box = element('select')
      box.append(...part.options.map(option => new Option(option.replace(/§./gs, ''))))
      box.selectedIndex = part.value
      box.disabled = off
      return { shown: box, read: () => box.selectedIndex }
    }
  }
}

function draw (view: FormView): void {
  const reads: Array<() => Value> = []
  $('form').className = view.kind
  write($('form-title'), view.title)
  write($('form-body'), view.body).hidden = !view.body
  $('form-parts').replaceChildren(...view.parts.map(part => {
    if (isField(part)) {
      const row = element('label', 'field'), { shown, read } = input(part)
      reads.push(read)
      row.append(write(element('span'), part.text), shown)
      if (part.tooltip) row.title = part.tooltip
      return row
    }
    if (part.type !== 'button') {
      reads.push(() => null)
      if ('text' in part) return write(element(part.type === 'header' ? 'h3' : 'p'), part.text)
      return part.type === 'divider' ? element('hr') : element('div', 'spacer')
    }
    const button = element('button'), { press } = part
    button.type = 'button'
    if (part.picture) {
      const picture = element('img')
      Object.assign(picture, { alt: '', referrerPolicy: 'no-referrer', src: part.picture })
      button.append(picture)
    }
    button.append(write(element('span'), part.text))
    button.addEventListener('click', () => { socket.emit('answerForm', view.key, { press }) })
    return button
  }))
  const { submit } = view
  $('form-submit').hidden = submit === undefined
  write($('form-submit'), submit ?? '')
  $<HTMLFormElement>('form-answer').onsubmit = event => {
    event.preventDefault()
    if (submit !== undefined) socket.emit('answerForm', view.key, { values: reads.map(read => read()) })
  }
}

socket.on('form', view => {
  const fresh = view && view.key !== open?.key
  open = view
  $('form').hidden = !view
  if (view) draw(view)
  if (fresh) onOpen()
})
$('form-close').addEventListener('click', closeForm)
$('open-settings').addEventListener('click', () => { socket.emit('openSettings') })
