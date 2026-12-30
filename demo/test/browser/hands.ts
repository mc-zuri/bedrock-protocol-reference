// What the checks do in the page: they type commands, turn the player, click blocks and read the slots.
import { page, ticks } from './game.ts'

export const PLAYER = 'Player'
export const text = (selector: string) => page.$eval(selector, one => one.textContent)
/** Waits until something is so in the page. */
export const until = (what: string, test: string, timeout = 15_000) => page.waitForFunction(test, { timeout }).catch(() => { throw new Error(`Not in time: ${what}`) })
export const command = async (line: string) => {
  await page.type('#command', line)
  await page.keyboard.press('Enter')
  // the keys are for the game again
  await page.$eval('#command', input => { (input as HTMLInputElement).blur() })
}
export const has = (selector: string, item: RegExp) => until(`${String(item)} in ${selector}`, `[...document.querySelectorAll('${selector} [data-tip]')].some(one => ${String(item)}.test(one.dataset.tip.split('\\n')[0]))`)
/** Clicks on a slot, by what is in it. The page draws the slots again with each change, so the mouse goes to a place and not to an element. */
export const press = async (selector: string, item?: RegExp, button: 'left' | 'right' = 'left') => {
  const { x, y } = await page.evaluate((where, source) => {
    const one = [...document.querySelectorAll<HTMLElement>(source === undefined ? where : `${where} [data-tip]`)].find(one => source === undefined || new RegExp(source).test(one.dataset['tip']!.split('\n')[0]!))!
    one.scrollIntoView({ block: 'nearest' })
    const { left, top, width, height } = one.getBoundingClientRect()
    return { x: left + width / 2, y: top + height / 2 }
  }, selector, item?.source)
  await page.mouse.click(x, y, { button })
}
/** Where the player stands, in blocks. */
export const feet = async () => (await text('#position')).trim().split(/\s+/).slice(0, 3).map(part => Math.floor(Number(part) + 0.01)) as [number, number, number]
export const button = (name: 'use' | 'attack', pressed: boolean) => page.evaluate((what, down) => {
  const { demo: { socket } } = globalThis as unknown as { demo: { socket: { emit: (...args: unknown[]) => void } } }
  socket.emit(what, down)
}, name, pressed)
/** Turns the player to a block, as the mouse in the view does. */
export const aim = async (x: number, y: number, z: number) => {
  await page.evaluate((to: number[]) => {
    const { demo: { look, view, turnBy } } = globalThis as unknown as { demo: { look: { yaw: number, pitch: number }, turnBy: (yaw: number, pitch: number) => void, view: { timeline: { at: (now: number) => { position: { x: number, y: number, z: number }, eyes: number } } } } }
    const { position, eyes } = view.timeline.at(performance.now()), dx = to[0]! + 0.5 - position.x, dy = to[1]! + 0.5 - position.y - eyes, dz = to[2]! + 0.5 - position.z
    turnBy(Math.atan2(-dx, dz) * 180 / Math.PI - look.yaw, -Math.atan2(dy, Math.hypot(dx, dz)) * 180 / Math.PI - look.pitch)
  }, [x, y, z])
  await ticks(4)
}
export const use = async (x: number, y: number, z: number) => {
  await aim(x, y, z)
  await button('use', true)
  await button('use', false)
}
export const opened = async (title: string, open: () => Promise<unknown>) => {
  await open()
  await until(`the screen ${title}`, `!document.getElementById('screen').hidden && document.getElementById('screen-title').textContent === '${title}'`)
}
export const closed = async () => {
  await page.keyboard.press('KeyE')
  await until('the screen to close', 'document.getElementById(\'screen\').hidden')
}
