// Over the view: the hotbar, the bars, the effects, and the button of who has died.
import type { Hud } from '../shared/messages.ts'
import { $, socket } from './page.ts'
import { element, slot } from './slots.ts'

let selected = 0

export function select (index: number): void {
  selected = (index + 9) % 9
  socket.emit('select', selected)
}
/** The next slot of the hotbar, or the one before. */
export function scroll (by: number): void { select(selected + by) }

function bar (name: string, value: number | undefined, most: number, text: string): HTMLElement[] {
  if (value === undefined) return []
  const all = element('div', `bar ${name}`), fill = element('span', 'fill')
  fill.style.width = `${Math.max(0, Math.min(1, value / most)) * 100}%`
  all.append(fill, element('span', 'text', text))
  return [all]
}

const time = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

socket.on('hud', ({ hotbar, offhand, selected: now, health, absorption = 0, food, air, level = 0, experience, effects, bosses, gameMode, dead, credits }: Hud) => {
  selected = now
  $('hotbar').replaceChildren(...hotbar.map((item, i) => {
    const button = slot('button', item)
    button.type = 'button'
    button.setAttribute('aria-pressed', String(i === now))
    button.addEventListener('click', () => {
      select(i)
      button.blur()
    })
    return button
  }), ...(offhand ? [slot('div', offhand)] : []))
  const survives = gameMode === 'survival' || gameMode === 'adventure'
  $('bars').replaceChildren(...(survives
    ? [...bar('health', health, 20, `Health ${Math.ceil(health ?? 0)}${absorption ? ` + ${Math.ceil(absorption)}` : ''}`), ...bar('food', food, 20, `Food ${Math.ceil(food ?? 0)}`), ...bar('air', air, 1, 'Air')]
    : []), ...bar('experience', experience, 1, `Level ${level}`))
  $('effects').replaceChildren(...effects.map(({ name, level: strength, seconds }) => element('li', '', `${name} ${strength}  ${seconds < 0 ? '' : time(seconds)}`)))
  $('bosses').replaceChildren(...bosses.map(({ name, progress, color, parts }) => {
    const row = element('li', '', name), line = element('div', 'boss'), fill = element('span', 'fill')
    line.dataset['color'] = color
    line.style.setProperty('--parts', String(parts))
    fill.style.width = `${Math.max(0, Math.min(1, progress)) * 100}%`
    line.append(fill)
    row.append(line)
    return row
  }))
  $('dead').hidden = !dead
  $('credits').hidden = !credits
  if (dead || credits) document.exitPointerLock()
})

$('respawn').addEventListener('click', () => { socket.emit('respawn') })
$('leave-credits').addEventListener('click', () => { socket.emit('leaveCredits') })
