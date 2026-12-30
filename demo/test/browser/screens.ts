// Every workstation: opened with a click in the world, and something made in it. How to start it is in game.ts.
import assert from 'node:assert/strict'
import { errors, page, play, shot, ticks, VERSION } from './game.ts'
import { button, closed, command, feet, has, opened, PLAYER, press, text, until, use } from './hands.ts'

const since = (version: string) => VERSION.localeCompare(version, 'en', { numeric: true }) >= 0
const give = async (items: string[], ...expected: RegExp[]) => {
  for (const item of items) await command(`give ${PLAYER} ${item}`)
  for (const item of expected) await has('#hotbar', item)
}

await play(async () => {
  await page.click('#actions-button')
  const [x, y, z] = await feet()
  // an animal of the world would be moved and clicked too
  await command('gamerule domobspawning false')
  await command('kill @e[type=!player]')
  /** An empty player before one block, or before an animal. */
  const before = async (block: string) => {
    await command(`clear ${PLAYER}`)
    await command('kill @e[type=item]')
    await command(`setblock ${x + 2} ${y} ${z} ${block}`)
    await ticks(10)
  }
  const open = (title: string) => opened(title, () => use(x + 2, y, z))

  if (since('1.21.0')) {
    await before('crafter')
    await give(['oak_planks 4'], /Planks$/)
    await open('Crafter')
    await press('#own', /Planks$/)
    await has('#cursor', /Planks$/)
    for (const cell of [1, 4]) {
      await press(`#station [aria-label=Grid] .grid > :nth-child(${cell})`, undefined, 'right')
      await ticks(4)
    }
    await until('sticks', 'document.querySelector("#take-result .icon") && /Stick$/.test(document.getElementById("take-result").getAttribute("aria-label"))')
    await press('#own [data-slot]')
    await ticks(6)
    await press('#station [aria-label=Grid] .grid > :nth-child(9)')
    await until('a shut cell', 'document.querySelectorAll(".slot.shut").length === 1')
    await shot('crafter')
    await closed()
    await command(`setblock ${x + 2} ${y + 1} ${z} redstone_block`)
    await ticks(20)
    await command(`setblock ${x + 2} ${y + 1} ${z} air`)
  }

  await before('lectern')
  await give(['writable_book'], /Book/)
  await page.keyboard.press('Digit1')
  await ticks(4)
  await use(x + 2, y, z)
  await until('the book on the lectern', '!document.querySelector("#hotbar [data-tip]")')
  await ticks(6)
  await opened('Lectern', () => use(x + 2, y, z))
  await page.waitForSelector('.book')
  await shot('lectern')
  await closed()

  await before('air')
  await command(since('1.19.70') ? `summon donkey ${x + 2} ${y} ${z} 0 0 minecraft:on_tame` : `summon donkey ${x + 2} ${y} ${z} minecraft:on_tame`)
  await command('effect @e[type=donkey] slowness 1000 255 true')
  await give(['chest', 'saddle'], /Chest$/, /Saddle$/)
  await page.keyboard.press('Digit1')
  await ticks(10)
  await command(`tp @e[type=donkey] ${x + 2} ${y} ${z}`)
  await ticks(10)
  await use(x + 2, y, z)
  await until('the chest on the donkey', '![...document.querySelectorAll("#hotbar [data-tip]")].some(one => /Chest$/.test(one.dataset.tip))')
  await page.keyboard.down('ShiftLeft')
  await ticks(6)
  await opened('Donkey', () => use(x + 2, y, z))
  await page.keyboard.up('ShiftLeft')
  await press('#own', /Saddle$/)
  await has('#cursor', /Saddle$/)
  await press('#station [aria-label=Saddle] [data-slot]')
  await has('#station [aria-label=Saddle]', /Saddle$/)
  assert.equal(await page.$$eval('#station [aria-label=Chest] [data-slot]', all => all.length), 15)
  await shot('donkey')
  await closed()
  await command('kill @e[type=donkey]')

  await button('use', false)
  assert.deepEqual([await text('#problems'), errors], ['0', []])
})
