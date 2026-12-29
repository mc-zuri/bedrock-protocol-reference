// Every other workstation and container: opened with a click in the world, and something made in it. How to start it is in game.ts.
import assert from 'node:assert/strict'
import { errors, name, page, play, shot, ticks, VERSION } from './game.ts'
import { closed, command, feet, has, opened, PLAYER, press, text, until, use } from './hands.ts'

const since = (version: string) => VERSION.localeCompare(version, 'en', { numeric: true }) >= 0
const shift = async (where: string, item?: RegExp) => {
  await page.keyboard.down('Shift')
  await press(where, item)
  await page.keyboard.up('Shift')
}
const choose = async (label: RegExp) => {
  await until(`the choice ${String(label)}`, `[...document.querySelectorAll('#choices button')].some(({ textContent }) => ${String(label)}.test(textContent))`)
  await page.$$eval('#choices button', (all, source) => { all.find(({ textContent }) => new RegExp(source).test(textContent))!.click() }, label.source)
}
/** Takes what it makes: into the inventory, or it stays on the cursor. */
const take = async (item: RegExp) => {
  await until('something to take', '!document.getElementById(\'take-result\').disabled')
  await page.keyboard.down('Shift')
  await page.$eval('#take-result', button => { button.dispatchEvent(new MouseEvent('click', { shiftKey: true })) })
  await page.keyboard.up('Shift')
  await has('#own', item)
}

await play(async () => {
  await page.click('#actions-button')
  const [x, y, z] = await feet()
  // an animal of the world would be moved and clicked too
  await command('gamerule domobspawning false')
  await command('kill @e[type=!player]')
  const station = async (block: string, title: string, items: Record<string, RegExp>, make?: () => Promise<unknown>) => {
    await command(`clear ${PLAYER}`)
    await command(`setblock ${x + 2} ${y} ${z} ${block}`)
    for (const [item, shown] of Object.entries(items)) {
      await command(`give ${PLAYER} ${item}`)
      await has('#hotbar', shown)
    }
    await ticks(6)
    await opened(title, () => use(x + 2, y, z))
    await make?.()
    await shot(`station-${block}`)
    await closed()
    console.log(name, title)
  }
  const all = async (...items: RegExp[]) => { for (const item of items) { await shift('#own', item); await has('#station', item) } }

  for (const [block, title] of [['barrel', 'Barrel'], ['undyed_shulker_box', 'Undyed Shulker Box'], ['hopper', 'Hopper'], ['dispenser', 'Dispenser'], ['dropper', 'Dropper'], ['ender_chest', 'Ender Chest']] as const) {
    if (block === 'undyed_shulker_box' && !since('1.20.0')) continue
    await station(block, title, { 'coal 3': /Coal$/ }, () => all(/Coal$/))
  }
  await station('crafting_table', 'Crafting Table', { 'planks 3': /Planks$/ }, async () => {
    await press('#own', /Planks$/)
    await has('#cursor', /Planks$/)
    for (const cell of [1, 4]) await press(`#station [aria-label=Grid] .grid > :nth-child(${cell})`, undefined, 'right')
    await take(/Stick$/)
  })
  for (const [block, title] of [['smoker', 'Smoker'], ['blast_furnace', 'Blast Furnace']] as const) {
    const raw = block === 'smoker' ? 'beef' : 'iron_ore'
    await station(block, title, { [`${raw} 1`]: /Beef|Iron Ore/, 'coal 2': /Coal$/ }, async () => {
      await all(/Beef|Iron Ore/, /Coal$/)
      await has('#station [aria-label=Output]', /./)
    })
  }
  await station('brewing_stand', 'Brewing Stand', { 'potion 1': /Water|Potion/, 'nether_wart 1': /Nether Wart/, 'blaze_powder 1': /Blaze Powder/ }, async () => {
    await all(/Water|Potion/, /Nether Wart/)
    await shift('#own', /Blaze Powder/)
    await until('the brewing', '[...document.querySelectorAll("#station progress")].at(-1).value > 0.05')
  })
  await command(`xp 40L ${PLAYER}`)
  await station('anvil', 'Anvil', { 'iron_sword 1': /Iron Sword/ }, async () => {
    await all(/Iron Sword/)
    await page.type('#name', 'Sting')
    await take(/Sting/)
    await page.$eval('#name', input => { (input as HTMLInputElement).blur() })
  })
  const lapis = since('1.16.220') ? 'lapis_lazuli 3' : 'dye 3 4'
  await station('enchanting_table', 'Enchanting Table', { 'iron_sword 1': /Iron Sword/, [lapis]: /Lapis/ }, async () => {
    await all(/Iron Sword/, /Lapis/)
    await choose(/^Offer 1/)
    await until('the enchantment', 'document.querySelector("#station .slot.enchanted")')
  })
  await command(`clear ${PLAYER}`)
  await command(`give ${PLAYER} iron_sword`)
  await has('#hotbar', /Iron Sword/)
  await command(`setblock ${x + 2} ${y} ${z} grindstone`)
  await command(`enchant ${PLAYER} sharpness 1`)
  await ticks(10)
  await opened('Grindstone', () => use(x + 2, y, z))
  await all(/Iron Sword/)
  await take(/Iron Sword/)
  await until('a sword without it', '!document.querySelector("#own .slot.enchanted")')
  await closed()
  await station('loom', 'Loom', { 'banner 1 15': /Banner/, [since('1.16.220') ? 'red_dye 1' : 'dye 1 1']: /Red Dye/ }, async () => {
    await all(/Banner/, /Red Dye/)
    await choose(/^bo$/i)
    await take(/Banner/)
  })
  await station('smithing_table', 'Smithing Table', { 'diamond_sword 1': /Diamond Sword/, 'netherite_ingot 1': /Netherite Ingot/, ...(since('1.20.0') && { 'netherite_upgrade_smithing_template 1': /Template|Upgrade/ }) }, async () => {
    await all(...since('1.20.0') ? [/Template|Upgrade/] : [], /Diamond Sword/, /Netherite Ingot/)
    await take(/Netherite Sword/)
  })
  await station('stonecutter_block', 'Stonecutter', { 'cobblestone 1': /Cobblestone$/ }, async () => {
    await all(/Cobblestone$/)
    await choose(/Cobblestone Wall/)
    await take(/Cobblestone Wall/)
  })
  await station('cartography_table', 'Cartography Table', { 'paper 1': /Paper/ }, async () => {
    await all(/Paper/)
    await take(/Map/)
  })
  await command(`fill ${x + 1} ${y - 1} ${z - 1} ${x + 3} ${y - 1} ${z + 1} iron_block`)
  await station('beacon', 'Beacon', { 'iron_ingot 1': /Iron Ingot/ }, async () => {
    await all(/Iron Ingot/)
    await page.select('#primary', '1')
    await ticks(90)
    await page.click('#confirm-beacon')
    await until('the payment', '!document.querySelector("#station [title]") || document.getElementById("screen").hidden')
    if (await page.$eval('#screen', screen => (screen as HTMLElement).hidden)) await opened('Beacon', () => use(x + 2, y, z))
  })
  await command(`clear ${PLAYER}`)
  await command(`setblock ${x + 2} ${y} ${z} air`)
  await command(`give ${PLAYER} emerald 64`)
  await has('#hotbar', /Emerald$/)
  // it would walk away
  await command(`fill ${x + 1} ${y} ${z - 1} ${x + 3} ${y + 1} ${z + 1} glass`)
  await command(`fill ${x + 1} ${y} ${z} ${x + 2} ${y + 1} ${z} air`)
  await command(`summon wandering_trader ${x + 2.5} ${y} ${z + 0.5}`)
  await ticks(10)
  await command('kill @e[type=trader_llama]')
  await command(`tp @e[type=wandering_trader] ${x + 2.5} ${y} ${z + 0.5}`)
  await ticks(6)
  await opened('Wandering Trader', () => use(x + 2, y, z))
  await choose(/^(\d+ )?Emerald→(?!.*Emerald)/)
  await until('the price', '!document.getElementById("take-result").disabled')
  const sold = await page.$eval('#take-result', button => (button as HTMLElement).title.replace(/^\d+ /, ''))
  await take(new RegExp(sold.replaceAll(/[^\w ]/g, '.')))
  await shot('station-trading')
  await closed()
  await command('kill @e[type=wandering_trader]')

  assert.deepEqual([await text('#problems'), errors], ['0', []])
})
