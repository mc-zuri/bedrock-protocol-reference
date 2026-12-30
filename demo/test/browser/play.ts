// Walks: with the keys, to a click, and on the map. How to start it is in game.ts.
import assert from 'node:assert/strict'
import type { WorldMap } from '../../web/map.ts'
import type { View } from '../../web/scene.ts'
import { errors, look, name, page, play, shot, ticks, WORLD } from './game.ts'

await play(async () => {
  // each walk switches on what it needs
  await page.$$eval('#walking input[type=checkbox]', all => { for (const one of all) one.checked = one.id === 'sprint' })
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
    console.log(name, what, to, said, { x, z }, 'corrected', (await look(page)).corrections)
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
    const clickMap = async (left: number, top: number) => {
      const place = await page.evaluate((x: number, y: number) => {
        const { map, view } = (globalThis as unknown as Demo).demo, canvas = document.querySelector<HTMLCanvasElement>('#map')!, { left, top } = canvas.getBoundingClientRect()
        return map.placeAt(canvas, view.timeline.at(performance.now())!, x - left, y - top)
      }, left, top)
      await page.mouse.click(left, top)
      return place
    }
    await walked('map', () => clickMap(450, 400))
    // out of a wall all around
    const corner = async () => { const { x, y, z } = (await look(page)).pose!.position; return [Math.floor(x) - 2, Math.round(y), Math.floor(z) - 2] as const }
    /** Fills the four sides around the player. */
    const around = async ([west, floor, north]: readonly [number, number, number], down: number, up: number, block: string, ...more: string[]) => {
      const sides = [[0, 0, 4, 0], [0, 4, 4, 4], [0, 0, 0, 4], [4, 0, 4, 4]] as const
      await page.click('#actions-button')
      for (const line of [...sides.map(([dx, dz, toX, toZ]) => `fill ${west + dx} ${floor + down} ${north + dz} ${west + toX} ${floor + up} ${north + toZ} ${block}`), ...more]) {
        await page.type('#command', line)
        await page.keyboard.press('Enter')
      }
      await page.click('#actions-button')
    }
    /** How many of the 16 cells around have ground at `floor` or over it, on the map. */
    const high = ([west, floor, north]: readonly [number, number, number]) => page.evaluate((west: number, north: number, floor: number) => {
      const { map } = (globalThis as unknown as Demo).demo, ring = Array.from({ length: 25 }, (_, i) => [i % 5, Math.floor(i / 5)] as const).filter(([x, z]) => x % 4 === 0 || z % 4 === 0)
      return ring.filter(([x, z]) => (map.top(west + x, north + z)?.y ?? -Infinity) >= floor).length
    }, west, north, floor)
    const inside = await corner()
    await around(inside, 0, 2, 'dirt')
    for (let left = 50; await high(inside) < 16; left--) { assert.ok(left, 'the wall is there'); await ticks(2) }
    await page.click('#dig')
    await walked('dig', () => clickMap(560, 330))
    // and over a moat without a ground
    const island = await corner(), [west, floor, north] = island
    await around(island, -4, -1, 'air', `give Player dirt 8`)
    for (let left = 50; await high([west, floor - 1, north]); left--) { assert.ok(left, 'the moat is there'); await ticks(2) }
    await page.click('#dig')
    await page.click('#build')
    await walked('build', () => clickMap(540, 420))
    assert.ok(await high([west, floor - 1, north]) > 0, 'a bridge is over the moat')
    // and out of a pen, through its door
    const pen = await corner()
    await around(pen, 0, 0, 'cobblestone_wall', `setblock ${pen[0] + 4} ${pen[1]} ${pen[2] + 2} wooden_door`)
    for (let left = 50; await high(pen) < 16; left--) { assert.ok(left, 'the pen is there'); await ticks(2) }
    await ticks(10)
    await page.click('#build')
    await page.click('#open-doors')
    await walked('door', () => clickMap(540, 372))
    // and over a lake in a boat
    const shore = await corner(), lake = [shore[0] + 6, shore[1] - 1, shore[2] - 8] as const
    await page.click('#actions-button')
    for (const line of [`fill ${lake[0]} ${lake[1]} ${lake[2]} ${lake[0] + 11} ${lake[1]} ${lake[2] + 20} water`, 'give Player oak_boat 1']) {
      await page.type('#command', line)
      await page.keyboard.press('Enter')
    }
    await page.click('#actions-button')
    await ticks(30)
    await page.click('#open-doors')
    await page.click('#boats')
    // who swims still has it
    const hasBoat = () => page.$$eval('#hotbar .slot', all => all.some(slot => /Boat/.test(slot.getAttribute('data-tip') ?? '')))
    assert.ok(await hasBoat())
    await walked('boat', () => clickMap(590, 372))
    assert.ok(!await hasBoat(), 'the boat stays on the water')
    // and over a wall in creative
    const start = await corner()
    await page.click('#boats')
    await around(start, 0, 5, 'stone', 'gamemode creative Player')
    for (let left = 50; await high(start) < 16; left--) { assert.ok(left, 'the high wall is there'); await ticks(2) }
    await ticks(10)
    await page.click('#fly')
    await walked('fly', () => clickMap(540, 372))
    assert.equal(await high(start), 16, 'the wall is whole')
    // and down from a tower with an elytra
    const foot = (await look(page)).pose!.position, tower = [Math.floor(foot.x), Math.round(foot.y), Math.floor(foot.z)] as const
    await page.click('#fly')
    await page.click('#actions-button')
    for (const line of ['gamemode survival Player', 'replaceitem entity Player slot.armor.chest 0 elytra', `fill ${tower[0]} ${tower[1]} ${tower[2]} ${tower[0]} ${tower[1] + 24} ${tower[2]} stone`, `tp Player ${tower[0]}.5 ${tower[1] + 25} ${tower[2]}.5`]) {
      await page.type('#command', line)
      await page.keyboard.press('Enter')
    }
    await page.click('#actions-button')
    for (let left = 50; (await look(page)).pose!.position.y < tower[1] + 24.9; left--) { assert.ok(left, 'the player is on the tower'); await ticks(2) }
    await ticks(20)
    await page.click('#glide')
    // the server tells of a teleport as of a correction
    let teleported = Number((await look(page)).corrections)
    assert.ok(teleported <= 1, `corrected ${teleported} times`)
    await walked('glide', () => clickMap(540, 450))
    assert.ok((await look(page)).pose!.position.y < tower[1] + 2, 'it is down')
    // and from another one into water out of a bucket
    const under = (await look(page)).pose!.position, post = [Math.floor(under.x), Math.round(under.y), Math.floor(under.z)] as const
    await page.click('#glide')
    await page.click('#actions-button')
    for (const line of ['clear Player', 'give Player water_bucket 1', `fill ${post[0]} ${post[1]} ${post[2]} ${post[0]} ${post[1] + 14} ${post[2]} stone`, `tp Player ${post[0]}.5 ${post[1] + 15} ${post[2]}.5`]) {
      await page.type('#command', line)
      await page.keyboard.press('Enter')
    }
    await page.click('#actions-button')
    for (let left = 50; (await look(page)).pose!.position.y < post[1] + 14.9; left--) { assert.ok(left, 'the player is on the post'); await ticks(2) }
    await ticks(20)
    await page.click('#avoid-mobs')
    await page.click('#pour-water')
    const again = Number((await look(page)).corrections)
    assert.ok(again <= teleported + 1, `corrected ${again - teleported} times`)
    teleported = again
    await walked('pour', () => clickMap(540, 372))
    assert.ok((await look(page)).pose!.position.y < post[1] + 1, 'it is down')
    await page.waitForFunction(() => [...document.querySelectorAll('#hotbar [data-tip]')].some(slot => /Water Bucket/.test(slot.getAttribute('data-tip')!)), { timeout: 5000 })
    const end = await look(page)
    assert.deepEqual([Number(end.corrections), end.problems, errors], [teleported, '', []])
  } else {
    await page.click('[data-mode=map]')
    await ticks(10)
    await shot('map')
  }
})
