// Beside the view: the calls of the client's API, and what goes on under it.
import type { GameMode, Setup, Task } from '../shared/messages.ts'
import { $, socket } from './page.ts'
import { element } from './slots.ts'

const form = $<HTMLFormElement>('actions'), what = $<HTMLSelectElement>('do')
const FIELDS: Record<Task['do'], string[]> = {
  plan: ['item', 'count'], craft: ['item', 'count'], smelt: ['item', 'fuel', 'count'], equip: ['item', 'to'], toss: ['item', 'count'], dig: ['at'], goto: ['at'], follow: ['entity'], consume: [], copy: ['at', 'corner'], build: ['at', 'file', 'turns', 'mirror', 'chests', 'helpers']
}

function choose (): void {
  const task = what.value as Task['do'], fields = FIELDS[task]
  for (const field of form.querySelectorAll<HTMLElement>('[data-field]')) field.hidden = !fields.includes(field.dataset['field']!)
  $('item').setAttribute('list', task === 'plan' || task === 'craft' ? 'crafts' : 'has')
}
what.addEventListener('change', choose)
choose()

form.addEventListener('submit', event => {
  event.preventDefault()
  const value = (id: string) => $<HTMLInputElement>(id).value.trim(), number = (id: string) => Math.trunc(Number(value(id))) || 0
  const all = { item: value('item'), entity: value('entity'), fuel: value('fuel'), to: value('to'), count: number('count'), at: { x: number('x'), y: number('y'), z: number('z') }, corner: { toX: number('to-x'), toY: number('to-y'), toZ: number('to-z') }, turns: number('turns'), helpers: number('helpers'), mirror: $<HTMLInputElement>('mirror').checked, chests: $<HTMLInputElement>('chests').checked }
  const { at, corner, ...fields } = Object.fromEntries(Object.entries(all).filter(([name]) => FIELDS[what.value as Task['do']].includes(name)))
  socket.emit('run', { do: what.value, ...fields, ...at as object, ...corner as object } as Task)
})
$('structure').addEventListener('change', () => {
  const file = $<HTMLInputElement>('structure').files?.[0]
  if (file) void file.arrayBuffer().then(bytes => { socket.emit('openStructure', file.name, bytes) })
})
$('cancel-task').addEventListener('click', () => { socket.emit('cancelTask') })
$<HTMLInputElement>('eat').addEventListener('change', () => { socket.emit('eatWhenHungry', $<HTMLInputElement>('eat').checked) })
$('command-form').addEventListener('submit', event => {
  event.preventDefault()
  const input = $<HTMLInputElement>('command')
  if (input.value.trim()) socket.emit('command', input.value.trim())
  input.value = ''
})

const GIVES = ['oak_boat', 'minecart', 'saddle', 'carrot_on_a_stick', 'elytra', 'firework_rocket', 'cobblestone', 'oak_planks', 'torch', 'water_bucket', 'lava_bucket', 'bucket', 'ender_pearl', 'golden_carrot', 'golden_apple', 'netherite_pickaxe', 'netherite_sword', 'bow', 'arrow', 'trident', 'shield', 'shears', 'flint_and_steel', 'bone_meal', 'lead', 'totem_of_undying']
$('gives').replaceChildren(...GIVES.map(name => new Option(name)))
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-setup]')) button.addEventListener('click', () => {
  socket.emit('setup', button.dataset['setup'] as Setup)
  button.blur()
})
$('cheats').addEventListener('submit', event => {
  event.preventDefault()
  socket.emit('give', $<HTMLInputElement>('give-item').value, $<HTMLInputElement>('give-count').valueAsNumber || 1)
})
const gameMode = $<HTMLSelectElement>('game-mode')
gameMode.addEventListener('change', () => {
  socket.emit('gameMode', gameMode.value as GameMode)
  gameMode.blur()
})
socket.on('hud', ({ gameMode: now }) => { if (document.activeElement !== gameMode) gameMode.value = now })

const list = (id: string, names: string[]) => { $(id).replaceChildren(...names.map(name => new Option(name))) }
socket.on('names', ({ crafts, has }) => {
  list('crafts', crafts)
  list('has', has)
})
socket.on('task', ({ task, state, text = '', code }) => {
  // the setups have no Cancel
  if (document.querySelector(`[data-setup="${task}"]`) || task === 'Give' || task === 'Game mode') {
    $('cheat').className = state
    $('cheat').textContent = state === 'running' ? `${task}…` : `${task}: ${text}`
    return
  }
  const running = state === 'running'
  $<HTMLButtonElement>('run').disabled = running
  $('cancel-task').hidden = !running
  const output = $('task')
  output.className = state
  output.textContent = `${task}${running ? `… ${text}` : `: ${code ? `${code}. ` : ''}${text}`}`
})

/** One of them is open, or none. */
export function toggle (panel: 'actions' | 'debug'): void {
  for (const id of ['actions', 'debug'] as const) {
    const show: boolean = id === panel && $(`${id}-panel`).hidden === true
    $(`${id}-panel`).hidden = !show
    $(`${id}-button`).setAttribute('aria-pressed', String(show))
    if (id === 'debug') socket.emit('watchDebug', show)
  }
}
for (const id of ['actions', 'debug'] as const) {
  $(`${id}-button`).addEventListener('click', ({ currentTarget }) => {
    toggle(id)
    // the space bar is for the player
    if (currentTarget instanceof HTMLElement) currentTarget.blur()
  })
}

socket.on('debug', ({ tick, speed, rise, onGround, columns, entities, waiting, packets }) => {
  const facts = { Tick: tick, Speed: `${speed.toFixed(2)} blocks/s`, 'Up or down': `${rise.toFixed(2)} blocks/s`, 'On the ground': onGround ? 'yes' : 'no', Columns: columns, Entities: entities, 'Waits for blobs of': waiting }
  $('facts').replaceChildren(...Object.entries(facts).flatMap(([name, value]) => [element('dt', '', name), element('dd', '', String(value))]))
  $('packets').replaceChildren(...packets.toReversed().map(({ tick: at, out, name, count }) => {
    const row = element('tr', out ? 'out' : 'in')
    row.append(...[String(at), out ? 'out' : 'in', name, String(count)].map(text => element('td', '', text)))
    return row
  }))
})
socket.on('health', ({ problems }) => { $('problem-list').replaceChildren(...problems.map(problem => element('li', '', problem))) })
