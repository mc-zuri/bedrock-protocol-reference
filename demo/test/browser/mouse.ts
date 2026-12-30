// The buttons of a real mouse in the world, with and without the lock of the mouse. How to start it is in game.ts; SETUPS="gear yard elytra portals".
import assert from 'node:assert/strict'
import { SETUPS } from '../../shared/messages.ts'
import type { View } from '../../web/scene.ts'
import { errors, look, name, page, play, shot, ticks } from './game.ts'
import { aim, feet, has, text, until } from './hands.ts'

const click = async (button: 'left' | 'right', count = 2) => {
  await page.mouse.down({ button })
  await ticks(count)
  await page.mouse.up({ button })
}
/** Typing it would give the mouse back. */
const say = (line: string) => page.evaluate((one: string) => { (globalThis as unknown as { demo: { socket: { emit: (...args: unknown[]) => void } } }).demo.socket.emit('command', one) }, line)
const label = (what: string, is: RegExp) => until(what, `${String(is)}.test(document.getElementById('aim').textContent)`)
const taken = (is: boolean) => until(is ? 'the mouse to be taken' : 'the mouse to be free', `(document.pointerLockElement !== null) === ${is}`)

await play(async () => {
  // they come in one order, whatever that of SETUPS is
  const wanted = SETUPS.filter(setup => process.env['SETUPS']?.split(' ').includes(setup)), last = wanted.at(-1)
  if (last) await until(`the setup ${last}`, `document.getElementById('cheat').textContent.startsWith('${last}: ')`, 45_000)
  if (wanted.includes('gear')) await has('#hotbar', /Netherite Pickaxe$/)
  console.log(name, await text('#cheat'), await page.$$eval('#hotbar [data-tip]', all => all.map(one => one.getAttribute('data-tip'))))
  await say('gamerule domobspawning false')
  // they walk in front of the block, and take the seats
  for (const type of ['cow', 'pig', 'sheep', 'villager', 'chicken']) await say(`kill @e[type=${type}]`)
  await page.keyboard.press('Digit1')
  const [x, y, z] = await feet()
  await page.mouse.move(400, 350)
  await click('left')
  await taken(true)

  // the block in front, with one press; stone by hand would take 7 seconds
  await say(`setblock ${x} ${y} ${z + 2} stone`)
  await ticks(10)
  await aim(x, y, z + 2)
  await label('the name of the block', /^Stone/)
  await shot('outline')
  await page.evaluate(() => {
    const seen: string[] = [], aim = document.getElementById('aim')!
    new MutationObserver(() => { seen.push(aim.textContent) }).observe(aim, { childList: true })
    Object.assign(globalThis, { seen })
  })
  await click('left', 12)
  await ticks(10)
  console.log(name, 'while it broke', await page.evaluate('seen'))
  await label('the stone to be gone', /^(?!Stone)/)

  // each is where nothing else is in the way
  const ride = async (type: string, title: string) => {
    await say(`tp @e[type=${type}] ${x} ${y} ${z + 3}`)
    await ticks(6)
    await aim(x, y, z + 3)
    await label(`the crosshair on the ${type}`, new RegExp(`^${title}`))
    const before = (await look(page)).pose!
    await click('right')
    await page.waitForFunction((x: number, z: number) => { const { position } = (globalThis as unknown as { demo: { view: View } }).demo.view.timeline.at(performance.now())!; return Math.hypot(position.x - x, position.z - z) > 1 }, { timeout: 5000 }, before.position.x, before.position.z).catch(() => {})
    const { position, eyes } = (await look(page)).pose!
    await shot(type)
    console.log(name, type, before.position, position, eyes)
    assert.ok(Math.hypot(position.x - before.position.x, position.z - before.position.z) > 1, `it sits on the ${type}`)
    assert.ok(position.y + eyes > y + 0.8, `the eyes are over the ${type}: ${position.y + eyes - y}`)
    await page.keyboard.down('ShiftLeft')
    await ticks(6)
    await page.keyboard.up('ShiftLeft')
    await ticks(10)
    await say(`kill @e[type=${type}]`)
    await say(`tp Player ${x}.5 ${y} ${z}.5`)
    await ticks(20)
  }
  if (wanted.includes('yard')) {
    await ride('boat', '.*Boat')
    await ride('minecart', 'Minecart')
    await ride('horse', 'Horse')
  }

  // a browser that refuses the lock says so, and the buttons work all the same
  await page.evaluate(() => {
    document.exitPointerLock()
    HTMLElement.prototype.requestPointerLock = () => Promise.reject(new Error('Not here'))
  })
  await taken(false)
  await page.mouse.move(420, 360)
  await click('left')
  await until('why there is no lock', '/Not here/.test(document.getElementById(\'mouse\').textContent)')
  await say(`setblock ${x} ${y} ${z + 2} stone`)
  await ticks(10)
  await page.mouse.move(430, 365)
  await aim(x, y, z + 2)
  await label('the stone again', /^Stone/)
  await click('left', 12)
  await label('the stone to be gone without the lock', /^(?!Stone)/)
  assert.deepEqual([await text('#problems'), errors], ['0', []])
})
