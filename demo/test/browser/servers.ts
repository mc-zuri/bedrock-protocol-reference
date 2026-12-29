// The other servers: SERVER=internal has the grid of all blocks. SERVER=proxy is before a dedicated server, and SERVER=remote
// before one that this script starts, found by its address; their world is then opened with the internal server. SERVER=socks goes to
// such a server through a SOCKS5 proxy.
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { VERSIONS } from '../../../src/index.ts'
import { startProxy } from '../../../test/support/socks.ts'
import { installed, startServer } from '../../../test/support/server.ts'
import { WORLDS } from '../../server/worlds/saved.ts'
import { CACHE, enter, errors, HASHES, leave, look, name, page, play, shot, ticks, VERSION, WORLD } from './game.ts'

const { SERVER = 'internal' } = process.env
const world = `test ${VERSION}${HASHES ? ' hashes' : ''}${CACHE ? ' cache' : ''}`
const own = SERVER === 'remote' || SERVER === 'socks' ? installed(VERSIONS, 26000).findLast(({ version }) => version === VERSION)! : undefined
const nethernet = VERSION.localeCompare('1.26.60', 'en', { numeric: true }) >= 0
const running = own && await startServer(own.build, own.port, nethernet ? 'nethernet' : 'raknet', { world: 'protocol-reference-remote', properties: { 'client-side-chunk-generation-enabled': false } })

const socksProxy = SERVER === 'socks' ? await startProxy() : undefined

const type = async (id: string, text: string) => {
  await page.click(id, { count: 3 })
  await page.type(id, text)
}
const save = async () => {
  await page.click('#proxy')
  await type('#save', world)
}
async function internal (): Promise<void> {
  await page.select('#server', 'internal')
  await page.select('#version', VERSION)
  if (HASHES) await page.click('#hashes')
}
async function proxy (): Promise<void> {
  await page.select('[name=world]', WORLD)
  await page.select('#version', VERSION)
  if (HASHES) await page.click('#hashes')
  await save()
}
async function remote (): Promise<void> {
  await page.select('#server', 'remote')
  await type('#port', String(own!.port))
  if (nethernet) {
    // a dedicated server answers there, but with nothing
    await page.click('#login-button')
    await page.waitForFunction(() => /does not tell its version/.test(document.getElementById('message')!.textContent ?? ''))
    await page.select('#version', VERSION)
  }
  await save()
}
async function socks (): Promise<void> {
  await page.select('#server', 'remote')
  await type('#port', String(own!.port))
  await type('#socks', `socks5://127.0.0.1:${socksProxy!.port}`)
  await page.click('#login-button')
  await page.waitForFunction(() => /Choose the version/.test(document.getElementById('message')!.textContent ?? ''))
  await page.select('#version', VERSION)
}
async function saved (): Promise<void> {
  await page.select('#server', 'internal')
  await page.select('#saved-world', world)
  assert.equal(await page.$eval('#version', at => (at as HTMLSelectElement).value), VERSION)
}
const top = async () => {
  const { x, z } = (await look(page)).pose!.position
  return page.evaluate((at: number[]) => (globalThis as unknown as { demo: { map: { top: (x: number, z: number) => { y: number, name: string } | undefined } } }).demo.map.top(at[0]!, at[1]!), [Math.floor(x), Math.floor(z)])
}
/** Some steps, and how fast the ticks come. */
async function walk (): Promise<{ far: number, rate: number }> {
  const from = (await look(page)).pose!, began = performance.now()
  await page.keyboard.down('KeyW')
  await ticks(60)
  await page.keyboard.up('KeyW')
  await ticks(10)
  const { pose } = await look(page), far = Math.hypot(pose!.position.x - from.position.x, pose!.position.z - from.position.z)
  return { far, rate: (pose!.tick - from.tick) / (performance.now() - began) * 1000 }
}
const healthy = async () => {
  const { corrections, problems } = await look(page)
  assert.deepEqual([corrections, problems, errors], ['0', '', []])
}

try {
  await play(async () => {
    const walked = await walk(), { pose } = await look(page), under = await top()
    await shot(SERVER)
    console.log(name, SERVER, walked, under)
    assert.ok(walked.far > 5, 'the player walks')
    await healthy()
    if (socksProxy) assert.ok(socksProxy.passed.out > 50 && socksProxy.passed.in > 50, 'it went through the proxy')
    if (SERVER === 'internal' || SERVER === 'socks') return
    await leave()
    await enter(saved)
    const again = (await look(page)).pose!, on = await top()
    await shot(`${SERVER}-saved`)
    assert.ok(Math.hypot(again.position.x - pose!.position.x, again.position.z - pose!.position.z) < 1, 'it goes on where the player was')
    assert.deepEqual(on, under)
    console.log(name, 'saved', await walk())
    await healthy()
  }, { internal, proxy, remote, socks }[SERVER]!)
} finally {
  socksProxy?.stop()
  await running?.stop()
  rmSync(join(WORLDS, world), { recursive: true, force: true })
}
