// The keys and the mouse, while the player plays.
import type { Key } from '../shared/messages.ts'
import { turnBy } from './look.ts'
import { socket } from './page.ts'

const KEYS: Record<string, Key> = {
  KeyW: 'forward', KeyS: 'back', KeyA: 'left', KeyD: 'right', Space: 'jump', ShiftLeft: 'sneak', ShiftRight: 'sneak',
  // Ctrl+W closes the tab before the page sees it
  ControlLeft: 'sprint', KeyR: 'sprint'
}
const WALKS = new Set<Key | undefined>(['forward', 'back', 'left', 'right'])
const ARROWS: Record<string, [yaw: number, pitch: number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
/** Degrees in a second. */
const ARROW_SPEED = 120
/** Degrees for each pixel of the mouse. */
const MOUSE_SPEED = 0.15
/** The cursor has jumped, as the lock began. */
const JUMP = 256

interface Listening {
  isPlaying: () => boolean
  /** A click on the view takes the mouse. */
  locks: () => boolean
  /** A screen has the keys. */
  busy: () => boolean
  /** The other keys. */
  press: (code: string, event: KeyboardEvent) => void
  /** The mouse in the world, while the view has it. */
  button: (button: number, pressed: boolean) => void
  scroll: (by: number) => void
  /** The arrows, in degrees. */
  turns: (yaw: number, pitch: number) => void
}

/** `view` takes the mouse. It gives whether a key moves the player. */
export function listen (view: HTMLElement, { isPlaying, locks, busy, press, button: click, scroll, turns }: Listening): () => boolean {
  const held = new Set<string>()
  const release = () => {
    if (held.size) socket.emit('releaseKeys')
    held.clear()
  }
  const typing = ({ target }: Event) => target instanceof HTMLInputElement || target instanceof HTMLSelectElement
  addEventListener('keydown', event => {
    if (!isPlaying() || typing(event) || event.metaKey || event.altKey) return
    const { code, repeat } = event, key = KEYS[code]
    if (busy()) {
      if (!repeat) press(code, event)
      return
    }
    if (key ?? ARROWS[code]) event.preventDefault()
    if (repeat || held.has(code)) return
    held.add(code)
    if (key) socket.emit('key', key, true)
    else if (!ARROWS[code]) press(code, event)
  })
  addEventListener('keyup', ({ code }) => {
    const key = KEYS[code]
    // another key for the same is still down
    if (held.delete(code) && key && ![...held].some(other => KEYS[other] === key)) socket.emit('key', key, false)
  })
  addEventListener('blur', release)
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) release() })
  view.addEventListener('pointerdown', ({ button, pointerType, target }) => {
    if (button === 0 && pointerType === 'mouse' && target instanceof HTMLCanvasElement && isPlaying() && !busy() && locks() && !document.pointerLockElement) void lock(view)
  })
  document.addEventListener('mousemove', ({ movementX: x, movementY: y }) => {
    if (document.pointerLockElement === view && Math.max(Math.abs(x), Math.abs(y)) < JUMP) turnBy(x * MOUSE_SPEED, y * MOUSE_SPEED)
  })
  for (const type of ['mousedown', 'mouseup'] as const) {
    document.addEventListener(type, ({ button }) => { if (document.pointerLockElement === view) click(button, type === 'mousedown') })
  }
  document.addEventListener('wheel', ({ deltaY }) => { if (document.pointerLockElement === view && deltaY) scroll(Math.sign(deltaY)) })
  let last = performance.now()
  const turn = (now: number) => {
    const degrees = ARROW_SPEED * Math.min(100, now - last) / 1000
    last = now
    for (const code of held) {
      const way = ARROWS[code]
      if (way) turns(way[0] * degrees, way[1] * degrees)
    }
    requestAnimationFrame(turn)
  }
  requestAnimationFrame(turn)
  return () => [...held].some(code => WALKS.has(KEYS[code]))
}

/** The browser refuses it for a moment after Escape: the next click asks again. */
async function lock (view: HTMLElement): Promise<void> {
  try {
    await view.requestPointerLock({ unadjustedMovement: true })
  } catch (error) {
    // not every system has the movement of the mouse without its acceleration
    if (error instanceof DOMException && error.name === 'NotSupportedError') await view.requestPointerLock()
  }
}
