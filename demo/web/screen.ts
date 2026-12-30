// The open screen: its slots, the player's, and what a workstation offers.
import type { Choice, ScreenView } from '../shared/messages.ts'
import { $, socket } from './page.ts'
import { element, picture, slot } from './slots.ts'

let open: ScreenView | null = null
let creative: Parameters<Parameters<typeof socket.on<'creative'>>[1]>[0] = []
/** The slot under the mouse, for the number keys and Q. */
let under: number | undefined
let onOpen = (): void => {}

export const isOpen = (): boolean => open !== null
export function whenOpened (does: () => void): void { onOpen = does }

/** A key that is pressed while a screen is open. */
export function screenKey (code: string): void {
  const digit = /^Digit([1-9])$/.exec(code)?.[1]
  if (code === 'KeyE' || code === 'Escape') socket.emit('closeScreen')
  else if (under !== undefined && digit) socket.emit('clickSlot', under, Number(digit) - 1)
  else if (under !== undefined && code === 'KeyQ') socket.emit('clickSlot', under, 'drop')
}

function choice ({ label, details = [], icon, cost, chosen = false, off = false }: Choice, choose: (shift: boolean) => void): HTMLElement {
  const button = element('button', 'choice')
  button.type = 'button'
  button.setAttribute('aria-pressed', String(chosen))
  for (const { icon: paid, label: name } of cost ?? []) button.append(picture(paid), element('span', '', name))
  if (cost?.length) button.append(element('span', '', '→'))
  if (icon?.length) button.append(picture(icon))
  button.append(element('span', '', label))
  if (details.length) button.append(element('small', '', details.join(', ')))
  button.disabled = off
  button.addEventListener('click', ({ shiftKey }) => { choose(shiftKey) })
  return button
}

function groups ({ groups: all }: ScreenView): HTMLElement[] {
  return all.map(({ label, columns, slots }) => {
    const group = element('div', 'group'), grid = element('div', 'grid')
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', label)
    grid.style.gridTemplateColumns = `repeat(${columns}, auto)`
    grid.append(...slots.map(({ id, item, shut = false }) => {
      const button = slot('button', item)
      button.type = 'button'
      button.dataset['slot'] = String(id)
      button.classList.toggle('shut', shut)
      if (shut) button.setAttribute('aria-label', 'Shut')
      return button
    }))
    group.append(element('h3', '', label), grid)
    return group
  })
}

function result ({ result: made }: ScreenView): HTMLElement[] {
  if (!made) return []
  const group = element('div', 'group'), button = slot('button', made.item)
  button.type = 'button'
  button.id = 'take-result'
  button.disabled = !made.ready
  if (!made.item) button.append(element('span', 'name', 'Take'))
  button.addEventListener('click', ({ shiftKey }) => { socket.emit('takeResult', shiftKey) })
  group.append(element('h3', '', 'Result'), button)
  if (made.note) button.dataset['tip'] = [...button.dataset['tip'] ? [button.dataset['tip']] : [], made.note].join('\n')
  return [group]
}

/** Two pages of the book on a lectern, side by side as in the game. */
function book ({ book: open }: ScreenView): HTMLElement[] {
  if (!open) return []
  const { title, author, pages, page } = open, both = element('div', 'book')
  both.setAttribute('aria-label', author ? `${title} by ${author}` : title)
  const turn = (label: string, by: number) => {
    const button = element('button', 'turn', by < 0 ? '‹' : '›'), to = (page - 1) / 2 + by
    button.type = 'button'
    button.setAttribute('aria-label', label)
    button.disabled = to < 0 || to * 2 >= pages.length
    button.addEventListener('click', () => { socket.emit('choose', to) })
    return button
  }
  both.append(...[page, page + 1].map(number => {
    const one = element('div', 'page'), text = pages[number - 1]
    if (text !== undefined) one.append(element('small', '', `Page ${number} of ${pages.length}`), element('p', '', text))
    return one
  }), turn('Last page', -1), turn('Next page', 1))
  return [both]
}

function draw (view: ScreenView): void {
  $('screen-title').textContent = view.title
  const [player, station] = [view.groups.slice(-2), view.groups.slice(0, -2)]
  $('station').replaceChildren(...book(view), ...groups({ ...view, groups: station }), ...result(view), ...view.progress.map(({ label, value }) => {
    const all = element('label', 'progress', label), bar = element('progress')
    bar.value = value
    all.append(bar)
    return all
  }))
  $('own').hidden = !!view.book
  $('own').replaceChildren(...groups({ ...view, groups: player }))
  $('choices').replaceChildren(...view.choices.map((one, i) => choice(one, () => { socket.emit('choose', i) })))
  $('choices').hidden = !view.choices.length
  $('rename').hidden = view.name === undefined
  $('beacon').hidden = !view.beacon
  $('creative').hidden = !view.creative
  $('cursor').replaceChildren(...(view.cursor ? [slot('div', view.cursor)] : []))
}

socket.on('screen', view => {
  const fresh = view && view.type !== open?.type
  open = view
  $('screen').hidden = !view
  under = undefined
  if (view) draw(view)
  if (fresh) {
    $<HTMLInputElement>('name').value = view.name ?? ''
    onOpen()
  }
})

// The mouse. The slots are made again with each change, so their parent listens

const slotOf = (target: EventTarget | null): number | undefined => {
  const id = target instanceof Element ? target.closest<HTMLElement>('[data-slot]')?.dataset['slot'] : undefined
  return id === undefined ? undefined : Number(id)
}
/** The second click counts only on the slot of the first. */
let last: number | undefined
$('screen').addEventListener('pointerdown', ({ target, button, shiftKey, detail }) => {
  const id = slotOf(target)
  if (id === undefined || button === 1) return
  const twice = detail === 2 && id === last && button === 0 && !shiftKey
  last = twice ? undefined : id
  socket.emit('clickSlot', id, shiftKey ? 'shift' : twice ? 'double' : button === 2 ? 'right' : 'left')
})
$('screen').addEventListener('pointerover', ({ target }) => { under = slotOf(target) })
$('screen').addEventListener('contextmenu', event => { event.preventDefault() })
// beside the panel
$('screen').addEventListener('pointerdown', ({ target, button }) => { if (target === $('screen') && open?.cursor) socket.emit('dropCursor', button === 2) })
addEventListener('pointermove', ({ clientX, clientY }) => { $('cursor').style.transform = `translate(${clientX}px, ${clientY}px)` })
$('close-screen').addEventListener('click', () => { socket.emit('closeScreen') })
$('name').addEventListener('input', () => { socket.emit('rename', $<HTMLInputElement>('name').value) })
$('confirm-beacon').addEventListener('click', () => { socket.emit('confirmBeacon', Number($<HTMLSelectElement>('primary').value), Number($<HTMLSelectElement>('secondary').value)) })

// The creative inventory

/** More would be slow to draw: the search finds the others. */
const SHOWN = 120
function drawCreative (): void {
  const search = $<HTMLInputElement>('creative-search').value.trim().toLowerCase()
  const found = creative.filter(({ label }) => label.toLowerCase().includes(search))
  $('creative-items').replaceChildren(...found.slice(0, SHOWN).map(({ entry, label, icon }) => {
    const button = slot('button', { name: label, label, count: 1, icon })
    button.type = 'button'
    button.addEventListener('click', ({ shiftKey }) => { socket.emit('takeCreative', entry, shiftKey) })
    return button
  }))
  $('creative-count').textContent = found.length > SHOWN ? `${SHOWN} of ${found.length}: search for the others` : ''
}
$('creative-search').addEventListener('input', drawCreative)
socket.on('creative', items => {
  creative = items
  drawCreative()
})
