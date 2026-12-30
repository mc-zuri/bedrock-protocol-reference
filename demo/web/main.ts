// The page: the login, and then the game.
import type { Route, Status, Vec } from '../shared/messages.ts'
import { orbit, turnOrbit, zoomOrbit, type Mode } from './camera.ts'
import { look, turnBy, wrap } from './look.ts'
import { closeForm, isFormOpen, whenFormOpened } from './forms.ts'
import { scroll, select } from './hud.ts'
import { listen } from './keys.ts'
import { listenToLogin } from './login.ts'
import { WorldMap } from './map.ts'
import { $, socket } from './page.ts'
import './aim.ts'
import { ROUTE_COLORS } from './route.ts'
import { showTips } from './tip.ts'
import { toggle } from './panels.ts'
import { View } from './scene.ts'
import { isOpen, screenKey, whenOpened } from './screen.ts'

type Shown = Mode | 'map'
const HINTS: Record<Shown, string> = {
  first: 'Click to look around, Esc frees the mouse. Hold left to break, right uses and mounts, Shift gets off. WASD walks, E: inventory, V: view.',
  third: 'Click to look around, Esc frees the mouse. Hold left to break, right uses and mounts, Shift gets off. WASD walks, E: inventory, V: view.',
  walk: 'Click a block to walk there, X stops. Drag with the right button to turn, the wheel zooms. WASD walks away from the camera.',
  map: 'Click a place to walk there, X stops. Drag to move the map, the wheel zooms, C goes back to the player.'
}
/** A press that moves further than this, in pixels, is a drag. */
const CLICK = 5

let status: Status = { stage: 'out' }
let mode: Shown = 'first', route: Route | undefined

const map = new WorldMap(), mapCanvas = $<HTMLCanvasElement>('map'), miniCanvas = $<HTMLCanvasElement>('minimap')
const view = new View($('view'), problem => { $('problem').textContent = problem })
// for the console, and for the tests
Object.assign(globalThis, { demo: { view, look, turnBy, socket, map } })

function show (next: Shown): void {
  // it goes on from where the player looks
  if (next === 'walk' && mode !== 'walk') Object.assign(orbit, { yaw: look.yaw, pitch: Math.max(30, look.pitch) })
  mode = next
  if (mode !== 'map') view.mode = mode
  if (mode === 'walk' || mode === 'map') document.exitPointerLock()
  mapCanvas.hidden = mode !== 'map'
  miniCanvas.hidden = mode === 'map'
  $('keys').textContent = HINTS[mode]
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) button.setAttribute('aria-pressed', String(button.dataset['mode'] === mode))
  for (const id of ['crosshair', 'aim']) $(id).hidden = mode !== 'first' && mode !== 'third'
}

socket.on('status', now => {
  status = now
  const playing = now.stage === 'playing'
  $('landing').hidden = playing
  $('game').hidden = !playing
  $('playing').textContent = now.version ?? ''
  if (!playing) document.exitPointerLock()
})

socket.on('pose', ({ position: { x, y, z }, yaw, pitch }) => { $('position').textContent = `${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)}  ${yaw.toFixed(0)}° ${pitch.toFixed(0)}°` })
socket.on('health', ({ corrections, problems }) => {
  $('corrections').textContent = String(corrections)
  $('problems').textContent = String(problems.length)
  $('problems').title = problems.join('\n')
})

listenToLogin(version => { if (version) view.prepare(version) })
for (const id of ['cancel', 'logout']) $(id).addEventListener('click', () => { socket.emit('logout') })
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) button.addEventListener('click', () => {
  show(button.dataset['mode'] as Shown)
  button.blur()
})

showTips()
for (const one of document.querySelectorAll<HTMLElement>('#colors [data-color]')) one.style.setProperty('--of', `#${ROUTE_COLORS[one.dataset['color'] as keyof typeof ROUTE_COLORS].toString(16).padStart(6, '0')}`)

// Walking to a click

const options = () => ({
  sprint: $<HTMLInputElement>('sprint').checked,
  jumpGaps: $<HTMLInputElement>('jump-gaps').checked,
  avoidEntities: $<HTMLInputElement>('avoid-entities').checked,
  avoidMobs: $<HTMLInputElement>('avoid-mobs').checked,
  pourWater: $<HTMLInputElement>('pour-water').checked,
  dig: $<HTMLInputElement>('dig').checked,
  build: $<HTMLInputElement>('build').checked,
  openDoors: $<HTMLInputElement>('open-doors').checked,
  boats: $<HTMLInputElement>('boats').checked,
  fly: $<HTMLInputElement>('fly').checked,
  glide: $<HTMLInputElement>('glide').checked,
  maxDrop: Math.max(1, Math.min(16, Math.round($<HTMLInputElement>('max-drop').valueAsNumber) || 3))
})
function goTo (block: Vec, face: Vec): void { socket.emit('goTo', block, face, options()) }
function clicked (x: number, y: number): void {
  const pose = view.timeline.at(performance.now())
  if (!pose) return
  if (mode === 'walk') {
    const picked = view.pick(x, y)
    if (picked) goTo(picked.block, picked.face)
  } else if (mode === 'map') {
    const { left, top } = mapCanvas.getBoundingClientRect(), place = map.placeAt(mapCanvas, pose, (x - left) * devicePixelRatio, (y - top) * devicePixelRatio), block = map.top(place.x, place.z)
    if (block) goTo({ x: block.x, y: block.y, z: block.z }, { x: 0, y: 1, z: 0 })
  }
}

let press: { x: number, y: number, button: number, dragged: boolean } | undefined
$('view').addEventListener('pointerdown', ({ clientX: x, clientY: y, button, target }) => {
  if ((mode === 'walk' || mode === 'map') && target instanceof HTMLCanvasElement) press = { x, y, button, dragged: false }
})
addEventListener('pointermove', ({ clientX: x, clientY: y }) => {
  if (!press) return
  if (!press.dragged && Math.hypot(x - press.x, y - press.y) < CLICK) return
  const dx = x - press.x, dy = y - press.y
  Object.assign(press, { x, y, dragged: true })
  if (mode === 'walk' && press.button === 2) turnOrbit(dx * 0.25, dy * 0.25)
  const pose = view.timeline.at(performance.now())
  if (mode === 'map' && pose) {
    const from = map.center ?? pose.position
    map.center = { x: from.x - dx / map.scale, z: from.z - dy / map.scale }
  }
})
addEventListener('pointerup', ({ clientX, clientY }) => {
  if (press && !press.dragged && press.button === 0) clicked(clientX, clientY)
  press = undefined
})
$('view').addEventListener('contextmenu', event => { event.preventDefault() })
$('view').addEventListener('wheel', event => {
  if (mode !== 'walk' && mode !== 'map') return
  event.preventDefault()
  if (mode === 'walk') zoomOrbit(event.deltaY > 0 ? 1.15 : 1 / 1.15)
  else map.zoom(event.deltaY > 0 ? 0.8 : 1.25)
}, { passive: false })

socket.on('world', () => {
  map.clear()
  route = undefined
})
socket.on('map', column => { map.add(column) })
socket.on('columnGone', at => { map.remove(at) })
socket.on('route', now => {
  route = now.path.length ? now : undefined
  view.show(route)
})
socket.on('walk', ({ state, to: { x, y, z }, message }) => {
  $('walk').textContent = state === 'failed' ? message ?? '' : `${{ going: 'Going to', there: 'Got to', stopped: 'Stopped on the way to' }[state]} ${x} ${y} ${z}`
})
/** In ms. */
const MINIMAP_EVERY = 100
let minimapAt = 0
function draw (now: number): void {
  // forward is away from the camera
  if (mode === 'walk' && isMoving() && Math.abs(wrap(orbit.yaw - look.yaw)) > 0.01) turnBy(wrap(orbit.yaw - look.yaw), 0)
  const pose = status.stage === 'playing' ? view.timeline.at(performance.now()) : undefined
  // what the player has passed is not drawn
  if (route && pose) {
    const far = ({ x, y, z }: Vec) => Math.hypot(x - pose.position.x, y - pose.position.y, z - pose.position.z)
    while (route.path.length > 1 && far(route.path[1]!) < far(route.path[0]!)) route.path.shift()
  }
  if (pose && mode === 'map') map.draw(mapCanvas, pose, look.yaw, route, { scale: map.scale * devicePixelRatio, center: map.center ?? pose.position })
  else if (pose && now - minimapAt >= MINIMAP_EVERY) {
    minimapAt = now
    map.draw(miniCanvas, pose, look.yaw, route, { scale: 2 * devicePixelRatio, center: pose.position })
  }
  requestAnimationFrame(draw)
}

const freeMouse = () => {
  document.exitPointerLock()
  socket.emit('releaseKeys')
}
whenOpened(freeMouse)
whenFormOpened(freeMouse)

const isMoving = listen($('view'), {
  isPlaying: () => status.stage === 'playing',
  locks: () => mode === 'first' || mode === 'third',
  busy: () => isOpen() || isFormOpen(),
  button: (button, pressed) => {
    if (button === 0) socket.emit('attack', pressed)
    if (button === 2) socket.emit('use', pressed)
  },
  scroll,
  mouse: taken => { $('mouse').textContent = typeof taken === 'string' ? `${taken}. The buttons work without it: move over the view to look around, a click asks for it again.` : '' },
  press: (code, event) => {
    if (isFormOpen()) {
      if (code === 'Escape') closeForm()
      return
    }
    if (isOpen()) {
      screenKey(code)
      return
    }
    const digit = /^Digit([1-9])$/.exec(code)?.[1]
    if (digit) select(Number(digit) - 1)
    if (code === 'KeyE') socket.emit('openInventory')
    if (code === 'KeyQ') socket.emit('dropHeld', event.ctrlKey)
    if (code === 'KeyP') toggle('actions')
    if (code === 'F3') {
      event.preventDefault()
      toggle('debug')
    }
    if (code === 'KeyV' || code === 'F5') show(mode === 'first' ? 'third' : 'first')
    if (code === 'KeyM') show(mode === 'map' ? view.mode : 'map')
    if (code === 'KeyX') socket.emit('stop')
    if (code === 'KeyC') map.center = undefined
  },
  turns: (yaw, pitch) => { if (mode === 'walk') turnOrbit(yaw, pitch); else turnBy(yaw, pitch) }
})
show('first')
requestAnimationFrame(draw)
