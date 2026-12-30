// The HUD, the screens and the panels; with MODE=creative that inventory, and the mouse in the world. How to start it is in game.ts.
import assert from 'node:assert/strict'
import { errors, MODE, name, page, play, shot, ticks } from './game.ts'
import { aim, button, closed, command, feet, has, opened, PLAYER, press, text, until, use } from './hands.ts'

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
async function creative (): Promise<void> {
  await opened('Inventory', () => page.keyboard.press('KeyE'))
  await page.type('#creative-search', 'cobblestone wall')
  await page.waitForSelector('#creative-items [data-tip]')
  await shot('creative')
  await page.keyboard.down('Shift')
  await page.click('#creative-items [data-tip]')
  await page.keyboard.up('Shift')
  await has('#own', /Wall$/)
  await page.$eval('#creative-search', input => { (input as HTMLInputElement).blur() })
  await closed()
  const slot = await page.$$eval('#hotbar .slot', all => all.findIndex(one => one.getAttribute('data-tip')?.endsWith('Wall')))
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
  await opened('Chest', () => use(x - 2, y, z))
  await page.keyboard.down('Shift')
  await press('#own', /Coal$/)
  await page.keyboard.up('Shift')
  await has('#station', /Coal$/)
  await shot('chest')
  await ticks(10)
  await press('#station', /Coal$/)
  await has('#cursor', /Coal$/)
  await press('#own [data-slot]')
  await has('#own', /Coal$/)
  await closed()

  const count = String((where: string, item: string) => [...document.querySelectorAll<HTMLElement>(`${where} [data-tip]`)].map(one => one.dataset['tip']!.split('\n')[0]!).filter(tip => new RegExp(item).test(tip)).reduce((sum, tip) => sum + (parseInt(tip) || 1), 0))
  const logs = Number(await page.evaluate(`(${count})('#hotbar', 'Log$')`))
  // a log into the grid, and its planks out of it
  await ticks(10)
  await opened('Inventory', () => page.keyboard.press('KeyE'))
  await press('#own', /Log$/)
  await has('#cursor', /Log$/)
  await press('#station [aria-label=Grid] [data-slot]', undefined, 'right')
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

  // after a cow until it is dead, and then something to eat
  await page.click('#actions-button')
  await command('gamerule domobspawning false')
  await command('kill @e[type=cow]')
  await ticks(30)
  await command(`summon cow ${x + 6} ${y} ${z + 6}`)
  await ticks(20)
  const following = run('follow', { entity: 'cow' })
  await ticks(100)
  const [nowX, , nowZ] = await feet()
  assert.ok(Math.hypot(nowX - x, nowZ - z) > 3, `it has followed: ${nowX} ${nowZ}`)
  await shot('follow')
  await command('kill @e[type=cow]')
  assert.match(await following, /The cow is gone/)
  await page.click('#eat')
  for (const line of ['difficulty easy', `give ${PLAYER} bread 1`]) await command(line)
  await has('#hotbar', /Bread$/)
  await command(`effect ${PLAYER} hunger 60 255 true`)
  await until('the bread to be eaten', '![...document.querySelectorAll(\'#hotbar [data-tip]\')].some(one => /Bread$/.test(one.dataset.tip))')
  await command(`effect ${PLAYER} clear`)
  await page.click('#eat')

  // dead, and back
  await command(`kill ${PLAYER}`)
  await until('the player to die', '!document.getElementById(\'dead\').hidden')
  await shot('dead')
  await page.click('#respawn')
  await until('the respawn', 'document.getElementById(\'dead\').hidden')
  await ticks(20)
  assert.deepEqual([await text('#problems'), errors], ['0', []])
})
