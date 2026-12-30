// Builds: a copy of some blocks, stopped and gone on with, and a file. How to start it is in game.ts.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ElementHandle } from 'puppeteer-core'
import { builderOf } from '../../../test/support/scene.ts'
import { errors, name, page, play, shot, ticks, VERSION } from './game.ts'
import { command, feet, has, PLAYER, text, until } from './hands.ts'

const fill = async (task: string, fields: Record<string, number | string>) => {
  await page.select('#do', task)
  for (const [id, value] of Object.entries(fields)) await page.$eval(`#${id}`, (input, to) => { (input as HTMLInputElement).value = to }, String(value))
}
const ended = async () => {
  await page.waitForFunction(() => /^(done|failed)$/.test(document.getElementById('task')!.className), { timeout: 120_000 })
  const said = await text('#task')
  await page.$eval('#task', output => { output.className = '' })
  console.log(name, JSON.stringify(said))
  return said
}
const run = async () => { await page.click('#run'); return ended() }

await play(async () => {
  await page.click('#actions-button')
  const [x, y, z] = await feet()
  // a hut of stone with a roof of planks
  for (const line of ['gamerule domobspawning false', `fill ${x + 3} ${y} ${z} ${x + 5} ${y + 2} ${z + 2} stone`, `fill ${x + 4} ${y} ${z + 1} ${x + 4} ${y + 1} ${z + 1} air`, `give ${PLAYER} stone 40`, `give ${PLAYER} dirt 32`]) await command(line)
  await has('#hotbar', /Dirt$/)
  await ticks(20)
  await fill('copy', { x: x + 3, y, z, 'to-x': x + 5, 'to-y': y + 2, 'to-z': z + 2 })
  assert.match(await run(), /3 × 3 × 3 blocks.*25 stone/s)
  await fill('build', { x: x - 5, y, z, turns: 1 })
  await page.click('#run')
  await until('some blocks to be placed', '/(1[0-4]) of 27/.test(document.getElementById(\'task\').textContent)')
  await page.click('#cancel-task')
  assert.match(await ended(), /cancelled/)
  assert.match(await run(), /Placed \d+ blocks$/)
  await shot('copy')
  await fill('copy', { x: x - 5, y, z, 'to-x': x - 3, 'to-y': y + 2, 'to-z': z + 2 })
  assert.match(await run(), /25 stone$/, 'it is whole, and nothing else is there')

  const file = join(tmpdir(), 'protocol-reference-post.mcstructure'), post = builderOf(VERSION)
  post.fill({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, 'stone')
  writeFileSync(file, post.take({ x: 1, y: 2, z: 1 }).write())
  await page.select('#do', 'build')
  await (await page.$('#structure') as ElementHandle<HTMLInputElement>).uploadFile(file)
  assert.match(await ended(), /1 × 2 × 1 blocks.*2 stone/s)
  await fill('build', { x, y, z: z + 4 })
  assert.match(await run(), /Placed 2 blocks$/)
  await shot('file')

  // two more players come, and take their part out of a chest
  for (const line of [`setblock ${x} ${y} ${z - 4} chest`, `replaceitem block ${x} ${y} ${z - 4} slot.container 0 stone 64`, `replaceitem block ${x} ${y} ${z - 4} slot.container 1 dirt 64`, 'clear @a', `give ${PLAYER} dirt 16`]) await command(line)
  await ticks(20)
  await fill('copy', { x: x + 3, y, z, 'to-x': x + 5, 'to-y': y + 2, 'to-z': z + 2 })
  await run()
  await fill('build', { x: x + 3, y, z: z - 9, turns: 0, helpers: 2 })
  await page.click('#chests')
  await page.click('#run')
  // two players join first
  await until('the helpers to build', '/([5-9]|[12]\\d) of 27/.test(document.getElementById(\'task\').textContent)', 45_000)
  await shot('helpers')
  assert.match(await ended(), /Placed 25 blocks$/)
  assert.deepEqual([await text('#problems'), errors], ['0', []])
})
