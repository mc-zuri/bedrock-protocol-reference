// Walks: with the keys, to a click, and on the map. How to start it is in game.ts.
import assert from 'node:assert/strict'
import type { WorldMap } from '../../web/map.ts'
import type { View } from '../../web/scene.ts'
import { errors, look, name, page, play, shot, ticks, WORLD } from './game.ts'

await play(async () => {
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

  // walking to a click: in the 3D view, and on the map
  type Demo = { demo: { view: View, map: WorldMap, look: { yaw: number } } }
  const walked = async (what: string, click: () => Promise<{ x: number, z: number }>) => {
    const to = await click()
    // the way is there while the player goes
    await page.waitForFunction(() => document.getElementById('walk')!.textContent!.startsWith('Going'), { timeout: 5000 })
    await ticks(6)
    await shot(what)
    await page.waitForFunction(() => !document.getElementById('walk')!.textContent!.startsWith('Going'), { timeout: 30_000 })
    const said = await page.$eval('#walk', output => output.textContent), { x, z } = (await look(page)).pose!.position
    console.log(name, what, to, said, { x, z })
    assert.match(said, /^Got to/)
    assert.ok(Math.hypot(x - to.x - 0.5, z - to.z - 0.5) < 1.5, `${what}: at ${x} ${z}, not ${to.x} ${to.z}`)
  }
  const maps = await page.evaluate(() => {
    const { map, view } = (globalThis as unknown as Demo).demo, { x, z } = view.timeline.at(performance.now())!.position
    return map.top(Math.floor(x), Math.floor(z))
  })
  assert.ok(maps, 'the map knows the block under the player')
  if (WORLD === 'flat') {
    await page.click('[data-mode=walk]')
    await ticks(10)
    await walked('walk', async () => {
      const spot = await page.evaluate(() => {
        const { view } = (globalThis as unknown as Demo).demo
        return view.pick(500, 250)
      })
      assert.ok(spot, 'a block is under the cursor')
      await page.mouse.click(500, 250)
      return { x: spot.block.x + (spot.face.y ? 0 : spot.face.x), z: spot.block.z + (spot.face.y ? 0 : spot.face.z) }
    })
    await page.click('[data-mode=map]')
    await ticks(5)
    await walked('map', async () => {
      const place = await page.evaluate(() => {
        const { map, view } = (globalThis as unknown as Demo).demo, canvas = document.querySelector<HTMLCanvasElement>('#map')!, { left, top } = canvas.getBoundingClientRect()
        return map.placeAt(canvas, view.timeline.at(performance.now())!, 450 - left, 400 - top)
      })
      await page.mouse.click(450, 400)
      return place
    })
    const end = await look(page)
    assert.deepEqual([end.corrections, end.problems, errors], ['0', '', []])
  } else {
    await page.click('[data-mode=map]')
    await ticks(10)
    await shot('map')
  }
})
