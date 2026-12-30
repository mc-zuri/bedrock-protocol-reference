// A game in a browser without a window, for the checks beside this file.
//   BEDROCK_SERVERS=<folder> BEDROCK_VIEWER=<checkout> VERSION=1.26.70 HASHES=1 CACHE=1 WORLD=normal MODE=creative node test/browser/play.ts
// It takes Chrome, or the browser of the BROWSER variable.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { launch, type Page } from 'puppeteer-core'
import type { View } from '../../web/scene.ts'

const { VERSION = '1.26.70', HASHES, CACHE, WORLD = 'flat', MODE = 'survival', BROWSER, PORT = '3100', SETUPS = '' } = process.env
export { CACHE, HASHES, MODE, VERSION, WORLD }
const OUT = join(import.meta.dirname, '../../../out/demo')
export const name = `${VERSION}${HASHES ? '-hashes' : ''}${CACHE ? '-cache' : ''}-${WORLD}${MODE === 'survival' ? '' : `-${MODE}`}`
mkdirSync(OUT, { recursive: true })

/** What the page has now. */
export const look = (page: Page) => page.evaluate(() => {
  const { view } = (globalThis as unknown as { demo: { view: View } }).demo, pose = view.timeline.at(performance.now())
  const text = (id: string) => document.getElementById(id)?.textContent ?? ''
  return { drawn: Object.keys(view.viewer.world.sectionMeshs).length, waiting: view.viewer.world.sectionsOutstanding.size, pose, camera: { x: view.viewer.camera.position.x, y: view.viewer.camera.position.y, z: view.viewer.camera.position.z }, message: text('message'), corrections: text('corrections'), problems: document.getElementById('problems')?.title ?? '', problem: text('problem') }
})

const server = spawn(process.execPath, [join(import.meta.dirname, '../../server/index.ts')], { env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise(resolve => { server.stdout.once('data', resolve) })
const browser = await launch({ ...(BROWSER ? { executablePath: BROWSER } : { channel: 'chrome' }), headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1000,700'], defaultViewport: { width: 1000, height: 700 } })
export const page = await browser.newPage(), errors: string[] = []
page.on('pageerror', error => { errors.push(String(error)) })
page.on('console', message => { if (message.type() === 'error') errors.push(`${message.text()} ${message.location().url ?? ''}`) })
export const shot = (what: string) => page.screenshot({ path: join(OUT, `${name}-${what}.png`) })
const wait = (ms: number) => new Promise(resolve => { setTimeout(resolve, ms) })
/** Waits by the ticks of the player: a busy computer has fewer in a second. */
export const ticks = async (count: number) => {
  const from = (await look(page)).pose!.tick
  await page.waitForFunction(end => ((globalThis as unknown as { demo: { view: View } }).demo.view.timeline.at(performance.now())?.tick ?? 0) >= end, { timeout: 40_000 }, from + count)
}
/** Waits until the blocks near the player are drawn; it fails when no more come. Far off it takes as long as the world is wild. */
async function nearDrawn (): Promise<void> {
  for (let last = '', since = performance.now(); ;) {
    const { done, progress } = await page.evaluate(() => {
      const { view } = (globalThis as unknown as { demo: { view: View } }).demo, { world } = view.viewer, at = view.timeline.at(performance.now())?.position
      const near = (key: string) => { const [x = 0, , z = 0] = key.split(',').map(Number); return Math.hypot(x - at!.x, z - at!.z) < 64 }
      const drawn = Object.keys(world.sectionMeshs), waiting = [...world.sectionsOutstanding]
      return { done: at !== undefined && drawn.filter(near).length >= 30 && !waiting.some(near), progress: `${drawn.length} drawn, ${waiting.length} to come` }
    })
    if (done) return
    if (progress !== last) [last, since] = [progress, performance.now()]
    assert.ok(performance.now() - since < 40_000, `No more blocks are drawn: ${progress}`)
    await wait(250)
  }
}
async function dedicated (): Promise<void> {
  await page.select('#version', VERSION)
  await page.select('[name=world]', WORLD)
  await page.select('[name=gameMode]', MODE)
  if (HASHES) await page.click('#hashes')
  await page.$$eval('[name=setup]', (boxes, wanted) => { for (const box of boxes as HTMLInputElement[]) box.checked = wanted.includes(box.value) }, SETUPS.split(' '))
}
/** Logs in with what `fill` writes in the form, and waits for the world. */
export async function enter (fill: () => Promise<void>): Promise<void> {
  await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('#login-button')!.disabled)
  await fill()
  await shot('login')
  await page.click('#login-button')
  // a server that has a key of its own is asked about
  const ended = await page.waitForFunction(() => {
    if (!document.getElementById('question')!.hidden) document.getElementById('yes')!.click()
    return !document.getElementById('game')!.hidden || (/[^…]$/.test(document.getElementById('message')!.textContent ?? '') && document.getElementById('cancel')!.hidden)
  }, { timeout: 60_000 })
  await ended.dispose()
  assert.equal((await look(page)).message, 'Playing…')
  await nearDrawn()
  await ticks(20)
}
export async function leave (): Promise<void> {
  await page.click('#logout')
  await page.waitForFunction(() => !document.getElementById('landing')!.hidden && document.getElementById('message')!.textContent === '', { timeout: 20_000 })
}
/** Logs in, waits for the world, plays and logs out. */
export async function play (does: () => Promise<void>, fill = dedicated): Promise<void> {
  let failed = true
  try {
    await page.goto(`http://${process.env['HOST'] ?? 'localhost'}:${PORT}`)
    if (CACHE) await page.click('#cache')
    await enter(fill)
    await does()
    await leave()
    failed = false
  } catch (error) {
    console.error(name, error, await look(page).catch(() => undefined), errors)
    await shot('failed').catch(() => {})
    // its server has to stop too
    await page.evaluate(() => { document.getElementById('logout')!.click() }).catch(() => {})
    await wait(8000)
  } finally {
    await browser.close()
    server.kill()
  }
  process.exitCode = failed ? 1 : 0
}
