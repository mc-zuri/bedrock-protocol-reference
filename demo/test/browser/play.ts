// Plays in a browser without a window: logs in, walks, and looks at what is drawn.
//   BEDROCK_SERVERS=<folder> BEDROCK_VIEWER=<checkout> VERSION=1.26.70 HASHES=1 CACHE=1 WORLD=normal npm run test:browser
// It takes Chrome, or the browser of the BROWSER variable.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { launch, type Page } from 'puppeteer-core'
import type { View } from '../../web/scene.ts'

const { VERSION = '1.26.70', HASHES, CACHE, WORLD = 'flat', BROWSER, PORT = '3100' } = process.env
const OUT = join(import.meta.dirname, '../../../out/demo')
const name = `${VERSION}${HASHES ? '-hashes' : ''}${CACHE ? '-cache' : ''}-${WORLD}`
mkdirSync(OUT, { recursive: true })

/** What the page has now. */
const look = (page: Page) => page.evaluate(() => {
  const { view } = (globalThis as unknown as { demo: { view: View } }).demo, pose = view.timeline.at(performance.now())
  const text = (id: string) => document.getElementById(id)?.textContent ?? ''
  return { drawn: Object.keys(view.viewer.world.sectionMeshs).length, waiting: view.viewer.world.sectionsOutstanding.size, pose, camera: { x: view.viewer.camera.position.x, y: view.viewer.camera.position.y, z: view.viewer.camera.position.z }, message: text('message'), corrections: text('corrections'), problems: document.getElementById('problems')?.title ?? '', problem: text('problem') }
})

const server = spawn(process.execPath, [join(import.meta.dirname, '../../server/index.ts')], { env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise(resolve => { server.stdout.once('data', resolve) })
const browser = await launch({ ...(BROWSER ? { executablePath: BROWSER } : { channel: 'chrome' }), headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1000,700'], defaultViewport: { width: 1000, height: 700 } })
const page = await browser.newPage(), errors: string[] = []
page.on('pageerror', error => { errors.push(String(error)) })
page.on('console', message => { if (message.type() === 'error') errors.push(`${message.text()} ${message.location().url ?? ''}`) })
const shot = (what: string) => page.screenshot({ path: join(OUT, `${name}-${what}.png`) })
const wait = (ms: number) => new Promise(resolve => { setTimeout(resolve, ms) })
/** Waits by the ticks of the player: a busy computer has fewer in a second. */
const ticks = async (count: number) => {
  const from = (await look(page)).pose!.tick
  await page.waitForFunction(end => ((globalThis as unknown as { demo: { view: View } }).demo.view.timeline.at(performance.now())?.tick ?? 0) >= end, { timeout: 20_000 }, from + count)
}
let failed = true
try {
  await page.goto(`http://localhost:${PORT}`)
  await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('#login-button')!.disabled)
  await page.select('#version', VERSION)
  await page.select('[name=world]', WORLD)
  if (HASHES) await page.click('#hashes')
  if (CACHE) await page.click('#cache')
  await shot('login')
  await page.click('#login-button')
  await page.waitForFunction(() => !document.getElementById('game')!.hidden || /[^…]$/.test(document.getElementById('message')!.textContent ?? ''), { timeout: 60_000 })
  assert.equal((await look(page)).message, 'Playing…')
  await page.waitForFunction(() => {
    const { world } = (globalThis as unknown as { demo: { view: View } }).demo.view.viewer
    return Object.keys(world.sectionMeshs).length >= 60 && !world.sectionsOutstanding.size
  }, { timeout: 40_000 })
  await ticks(20)
  await shot('first')
  const before = await look(page), start = performance.now()
  await page.keyboard.down('KeyW')
  await ticks(30)
  await page.keyboard.press('Space')
  await ticks(20)
  await page.keyboard.up('KeyW')
  const rate = ((await look(page)).pose!.tick - before.pose!.tick) / (performance.now() - start) * 1000
  await page.keyboard.down('ArrowRight')
  await page.waitForFunction(yaw => Math.abs((globalThis as unknown as { demo: { look: { yaw: number } } }).demo.look.yaw - yaw) > 40, {}, before.pose!.yaw)
  await page.keyboard.up('ArrowRight')
  await page.keyboard.press('KeyV')
  await ticks(20)
  const after = await look(page)
  await shot('third')
  const far = Math.hypot(after.pose!.position.x - before.pose!.position.x, after.pose!.position.z - before.pose!.position.z)
  const turned = after.pose!.yaw - before.pose!.yaw, behind = Math.hypot(after.camera.x - after.pose!.position.x, after.camera.y - after.pose!.position.y - after.pose!.eyes, after.camera.z - after.pose!.position.z)
  console.log(name, { drawn: after.drawn, rate, far, turned, behind, corrections: after.corrections, problems: after.problems, errors })
  assert.equal(after.problem, '')
  if (WORLD === 'flat') assert.ok(far > 5, `walked ${far}`)
  assert.ok(Math.abs(turned) > 30, `turned ${turned}`)
  assert.ok(behind > 0.2 && behind < 4.2, `the camera is ${behind} behind`)
  assert.deepEqual([after.corrections, after.problems, errors], ['0', '', []])
  await page.click('#logout')
  await page.waitForFunction(() => !document.getElementById('landing')!.hidden && document.getElementById('message')!.textContent === '', { timeout: 20_000 })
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
