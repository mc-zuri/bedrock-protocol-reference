// The HUD, the screens and the panels; with MODE=creative that inventory, and the mouse in the world. How to start it is in game.ts.
import assert from 'node:assert/strict'
import { errors, MODE, name, page, play, shot, ticks } from './game.ts'

const PLAYER = 'Player'
const text = (selector: string) => page.$eval(selector, one => one.textContent)
/** Waits until something is so in the page. */
const until = (what: string, test: string) => page.waitForFunction(test, { timeout: 15_000 }).catch(() => { throw new Error(`Not in time: ${what}`) })
const command = async (line: string) => {
  await page.type('#command', line)
  await page.keyboard.press('Enter')
}
const has = (selector: string, item: RegExp) => until(`${String(item)} in ${selector}`, `[...document.querySelectorAll('${selector} [title]')].some(({ title }) => ${String(item)}.test(title))`)
const slotWith = (selector: string, item: RegExp) => page.evaluateHandle((where, source) => [...document.querySelectorAll<HTMLElement>(`${where} [title]`)].find(({ title }) => new RegExp(source).test(title))!, selector, item.source)
const run = async (task: string, fields: Record<string, string>) => {
  await page.select('#do', task)
  for (const [id, value] of Object.entries(fields)) await page.$eval(`#${id}`, (input, to) => { (input as HTMLInputElement).value = to }, value)
  await page.click('#run')
  await page.waitForFunction(() => /^(done|failed)$/.test(document.getElementById('task')!.className), { timeout: 40_000 })
  const said = await text('#task')
  await page.$eval('#task', output => { output.className = '' })
  console.log(name, task, JSON.stringify(said))
  return said
}
/** Where the player stands, in blocks. */
const feet = async () => (await text('#position')).trim().split(/\s+/).slice(0, 3).map(part => Math.floor(Number(part) + 0.01)) as [number, number, number]
const button = (name: 'use' | 'attack', pressed: boolean) => page.evaluate((what, down) => {
  const { demo: { socket } } = globalThis as unknown as { demo: { socket: { emit: (...args: unknown[]) => void } } }
  socket.emit(what, down)
}, name, pressed)
/** Turns the player to a block, as the mouse in the view does. */
const aim = async (x: number, y: number, z: number) => {
  await page.evaluate((to: number[]) => {
    const { demo: { look, view, turnBy } } = globalThis as unknown as { demo: { look: { yaw: number, pitch: number }, turnBy: (yaw: number, pitch: number) => void, view: { timeline: { at: (now: number) => { position: { x: number, y: number, z: number }, eyes: number } } } } }
    const { position, eyes } = view.timeline.at(performance.now()), dx = to[0]! + 0.5 - position.x, dy = to[1]! + 0.5 - position.y - eyes, dz = to[2]! + 0.5 - position.z
    turnBy(Math.atan2(-dx, dz) * 180 / Math.PI - look.yaw, -Math.atan2(dy, Math.hypot(dx, dz)) * 180 / Math.PI - look.pitch)
  }, [x, y, z])
  await ticks(4)
}
const use = async (x: number, y: number, z: number) => {
  await aim(x, y, z)
  await button('use', true)
  await button('use', false)
}
const opened = async (title: string, open: () => Promise<unknown>) => {
  await open()
  await until(`the screen ${title}`, `!document.getElementById('screen').hidden && document.getElementById('screen-title').textContent === '${title}'`)
}
const closed = async () => {
  await page.keyboard.press('KeyE')
  await until('the screen to close', 'document.getElementById(\'screen\').hidden')
}

async function creative (): Promise<void> {
  await opened('Inventory', () => page.keyboard.press('KeyE'))
  await page.type('#creative-search', 'cobblestone wall')
  await page.waitForSelector('#creative-items [title]')
  await shot('creative')
  await page.keyboard.down('Shift')
  await page.click('#creative-items [title]')
  await page.keyboard.up('Shift')
  await has('#own', /Wall$/)
  await page.$eval('#creative-search', input => { (input as HTMLInputElement).blur() })
  await closed()
  const slot = await page.$$eval('#hotbar .slot', all => all.findIndex(one => one.getAttribute('title')?.endsWith('Wall')))
  assert.ok(slot >= 0, 'it is in the hotbar')
  await page.keyboard.press(`Digit${slot + 1}` as 'Digit1')
  const [x, y, z] = await feet(), top = () => page.evaluate((at: number[]) => (globalThis as unknown as { demo: { map: { top: (x: number, z: number) => { name: string } | undefined } } }).demo.map.top(at[0]!, at[1]!)?.name, [x, z + 2])
  const becomes = async (what: string, test: (name: string | undefined) => boolean) => {
    for (let i = 0; i < 20 && !test(await top()); i++) await ticks(5)
    assert.ok(test(await top()), `${what}: ${await top()}`)
  }
  const before = await top()
  await ticks(5)
  await use(x, y - 1, z + 2)
  await becomes('a wall is built', name => /wall/.test(name ?? ''))
  await shot('built')
  await aim(x, y, z + 2)
  await button('attack', true)
  await becomes('the wall is gone', name => name === before)
  await button('attack', false)
  assert.deepEqual([await text('#corrections'), await text('#problems'), errors], ['0', '0', []])
}

await play(MODE === 'creative' ? creative : async () => {
  await page.click('#actions-button')
  for (const line of [`give ${PLAYER} oak_log 8`, `give ${PLAYER} log 8`, `give ${PLAYER} iron_ore 2`, `give ${PLAYER} coal 4`, `give ${PLAYER} iron_helmet 1`]) await command(line)
  await has('#hotbar', /Coal$/)
  await has('#hotbar', /Helmet$/)
  await shot('actions')
  const pictures = await page.$$eval('#hotbar .icon > span', all => all.length), named = await page.$$eval('#hotbar .slot > .name', all => all.map(one => one.textContent))
  assert.deepEqual([pictures > 3, named], [true, []], 'every item has its picture')

  assert.match(await run('plan', { item: 'wooden_pickaxe', count: '1' }), /at a crafting table/)
  assert.match(await run('craft', { item: 'crafting_table', count: '1' }), /Made 1$/)
  assert.match(await run('craft', { item: 'diamond_pickaxe', count: '1' }), /not_possible.*diamond/s)
  assert.match(await run('equip', { item: 'iron_helmet', to: 'head' }), /It is in head/)
  assert.match(await run('smelt', { item: 'iron_ore', fuel: 'coal', count: '1' }), /not_possible.*furnace/)

  const [x, y, z] = await feet()
  for (const line of [`setblock ${x + 2} ${y} ${z} furnace`, `setblock ${x} ${y} ${z + 2} crafting_table`, `setblock ${x - 2} ${y} ${z} chest`, `setblock ${x} ${y} ${z - 2} stonecutter_block`]) await command(line)
  await ticks(20)
  assert.match(await run('smelt', { item: 'iron_ore', fuel: 'coal', count: '1' }), /Got 1 iron_ingot/)
  assert.match(await run('craft', { item: 'wooden_pickaxe', count: '1' }), /Made 1$/)
  await has('#hotbar', /Pickaxe$/)
  await page.click('#actions-button')

  // the mouse: from the hotbar into a chest and back, with the shift key and by hand
  await opened('Container', () => use(x - 2, y, z))
  await page.keyboard.down('Shift')
  await (await slotWith('#own', /Coal$/)).click()
  await page.keyboard.up('Shift')
  await has('#station', /Coal$/)
  await shot('chest')
  await ticks(10)
  await (await slotWith('#station', /Coal$/)).click()
  await has('#cursor', /Coal$/)
  await page.click('#own [data-slot]')
  await has('#own', /Coal$/)
  await closed()

  const count = String((where: string, item: string) => [...document.querySelectorAll<HTMLElement>(`${where} [title]`)].filter(({ title }) => new RegExp(item).test(title)).reduce((sum, { title }) => sum + (parseInt(title) || 1), 0))
  const logs = Number(await page.evaluate(`(${count})('#hotbar', 'Log$')`))
  // a log into the grid, and its planks out of it
  await ticks(10)
  await opened('Inventory', () => page.keyboard.press('KeyE'))
  await (await slotWith('#own', /Log$/)).click()
  await has('#cursor', /Log$/)
  await page.click('#station [aria-label=Grid] [data-slot]', { button: 'right' })
  await until('a result', '!document.getElementById(\'take-result\').disabled')
  await shot('inventory')
  await closed()
  // what lay in the grid is back
  await until(`${logs} logs`, `(${count})('#hotbar', 'Log$') === ${logs}`)

  await ticks(10)
  await opened('Furnace', () => use(x + 2, y, z))
  await shot('furnace')
  await closed()

  await page.click('#debug-button')
  await until('packets in the debug panel', 'document.querySelectorAll(\'#packets tr\').length > 5')
  await shot('debug')
  await page.click('#debug-button')

  // dead, and back
  await page.click('#actions-button')
  await command(`kill ${PLAYER}`)
  await until('the player to die', '!document.getElementById(\'dead\').hidden')
  await shot('dead')
  await page.click('#respawn')
  await until('the respawn', 'document.getElementById(\'dead\').hidden')
  await ticks(20)
  assert.deepEqual([await text('#problems'), errors], ['0', []])
})
