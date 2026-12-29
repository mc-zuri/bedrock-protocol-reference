// The page: the login, and then the game.
import type { Status } from '../shared/messages.ts'
import type { Mode } from './camera.ts'
import { look } from './look.ts'
import { listen } from './keys.ts'
import { $, socket } from './page.ts'
import { View } from './scene.ts'

const STAGES: Record<Status['stage'], string> = { out: '', server: 'Starting the server', joining: 'Joining', playing: 'Playing' }
const MODES: Mode[] = ['first', 'third']

const form = $<HTMLFormElement>('login'), version = $<HTMLSelectElement>('version'), hashes = $<HTMLInputElement>('hashes'), cache = $<HTMLInputElement>('cache')
const loginButton = $<HTMLButtonElement>('login-button')
let status: Status = { stage: 'out' }
let known = new Map<string, boolean>()

const view = new View($('view'), problem => { $('problem').textContent = problem })
// for the console, and for the tests
Object.assign(globalThis, { demo: { view, look, socket } })

function show (mode: Mode): void {
  view.mode = mode
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) button.setAttribute('aria-pressed', String(button.dataset['mode'] === mode))
  $('crosshair').hidden = mode !== 'first'
}

function choose (): void {
  const can = known.get(version.value) === true
  hashes.disabled = !can
  if (!can) hashes.checked = false
}

socket.on('choices', ({ versions, problem = '' }) => {
  const chosen = version.value || localStorage.getItem('version')
  known = new Map(versions.map(one => [one.version, one.hashes]))
  version.replaceChildren(...versions.map(one => new Option(`${one.version}  (server ${one.build})`, one.version, false, one.version === chosen)))
  $('message').textContent = problem
  loginButton.disabled = !versions.length
  choose()
})

socket.on('status', now => {
  status = now
  const { stage, message = '' } = now, playing = stage === 'playing'
  $('landing').hidden = playing
  $('game').hidden = !playing
  loginButton.disabled = stage !== 'out' || !known.size
  $('cancel').hidden = stage === 'out'
  if (stage !== 'out' || message) $('message').textContent = message || `${STAGES[stage]}…`
  else if (known.size) $('message').textContent = ''
  $('playing').textContent = now.version ?? ''
  if (!playing) document.exitPointerLock()
})

socket.on('pose', ({ position: { x, y, z }, yaw, pitch }) => { $('position').textContent = `${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)}  ${yaw.toFixed(0)}° ${pitch.toFixed(0)}°` })
socket.on('health', ({ corrections, problems }) => {
  $('corrections').textContent = String(corrections)
  $('problems').textContent = String(problems.length)
  $('problems').title = problems.join('\n')
})

version.addEventListener('change', choose)
form.addEventListener('submit', event => {
  event.preventDefault()
  const data = new FormData(form)
  localStorage.setItem('version', version.value)
  socket.emit('login', {
    version: version.value,
    hashes: hashes.checked,
    cache: cache.checked,
    world: data.get('world') === 'normal' ? 'normal' : 'flat',
    gameMode: data.get('gameMode') === 'creative' ? 'creative' : 'survival'
  })
})
for (const id of ['cancel', 'logout']) $(id).addEventListener('click', () => { socket.emit('logout') })
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) button.addEventListener('click', () => {
  show(button.dataset['mode'] as Mode)
  button.blur()
})
listen($('view'), () => status.stage === 'playing', code => {
  if (code === 'KeyV' || code === 'F5') show(MODES[(MODES.indexOf(view.mode) + 1) % MODES.length]!)
})
show('first')
