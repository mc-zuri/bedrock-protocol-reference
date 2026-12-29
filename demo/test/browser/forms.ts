// The forms of a script and an NPC, answered in the page. The world has the pack of the tests. How to start it is in game.ts.
import assert from 'node:assert/strict'
process.env['TEST_PACK'] = '1'
const { errors, name, page, play, shot, ticks } = await import('./game.ts')

const text = (selector: string) => page.$eval(selector, one => one.textContent)
const until = (what: string, test: string) => page.waitForFunction(test, { timeout: 15_000 }).catch(() => { throw new Error(`Not in time: ${what}`) })
const command = (line: string) => page.evaluate(what => { (globalThis as unknown as { demo: { socket: { emit: (...args: unknown[]) => void } } }).demo.socket.emit('command', what) }, line)
const shows = async (title: string, form: string) => {
  await command(form)
  await until(`the form ${title}`, `!document.getElementById('form').hidden && document.getElementById('form-title').textContent === '${title}'`)
  await shot(`form-${title.toLowerCase()}`)
}
const gone = (what: string) => until(`${what} is gone`, 'document.getElementById(\'form\').hidden')
/** The buttons in the form, by their texts. */
const buttons = () => page.$$eval('#form-parts button', all => all.map(one => one.textContent))
const press = async (label: string) => {
  const all = await page.$$('#form-parts button'), index = (await buttons()).indexOf(label)
  assert.ok(index >= 0, label)
  await all[index]!.click()
}
const pictures = () => page.$$eval('#form-parts img', all => all.map(one => one.complete && one.naturalWidth > 0))

await play(async () => {
  await ticks(40)
  await shows('Apple', 'scriptevent reference:action')
  assert.equal(await text('#form-body'), 'body Yes')
  assert.deepEqual([await buttons(), await pictures()], [['plain', 'No', 'last'], [true]])
  await press('last')
  await gone('the form')

  await ticks(5)
  await shows('Apple', 'scriptevent reference:action')
  await page.keyboard.press('Escape')
  await gone('the form that was closed with Escape')

  await ticks(5)
  await shows('message', 'scriptevent reference:message')
  await press('second')
  await gone('the question')

  await ticks(5)
  await shows('modal', 'scriptevent reference:modal')
  await page.click('#form-parts input:not([type])', { count: 3 })
  await page.keyboard.type('Alex')
  await page.click('#form-parts input[type=checkbox]')
  await page.select('#form-parts select', 'red')
  await page.click('#form-submit')
  await gone('the form with fields')

  const [x, y, z] = (await text('#position')).trim().split(/\s+/).slice(0, 3).map(part => Math.floor(Number(part) + 0.01)) as [number, number, number]
  await command(`summon npc ${x + 2} ${y} ${z}`)
  await ticks(20)
  await shows('Guide', 'dialogue open @e[type=npc] Player reference_npc')
  assert.deepEqual([await text('#form-body'), await buttons()], ['one Apple', ['first', 'second']])
  await press('second')
  await ticks(10)
  await page.evaluate(() => { document.getElementById('form-close')!.click() })
  await gone('the NPC')
  assert.deepEqual([await text('#problems'), errors], ['0', []])
  console.log(name, 'forms answered')
})
