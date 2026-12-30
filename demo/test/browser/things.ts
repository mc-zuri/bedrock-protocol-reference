// What a player sees and does by hand: building with the button held, buckets, a rod, particles, tooltips and the poses. How to start it is in game.ts.
import assert from 'node:assert/strict'
import type { View } from '../../web/scene.ts'
import { errors, look, name, page, play, shot, ticks } from './game.ts'
import { aim, closed, has, opened, PLAYER, press, text, until, use } from './hands.ts'

type Demo = { demo: { view: View, socket: { emit: (...args: unknown[]) => void } } }
/** Typing it would give the mouse back. */
const say = (line: string) => page.evaluate((one: string) => { (globalThis as unknown as Demo).demo.socket.emit('command', one) }, line)
const particles = () => page.evaluate(() => (globalThis as unknown as Demo).demo.view.particles.count)
const pose = async () => (await look(page)).pose!
/** The player as it was at the start: at one place, with only these things. */
const begin = async (x: number, y: number, z: number, ...items: Array<[string, RegExp]>) => {
  await say(`clear ${PLAYER}`)
  await say(`tp ${PLAYER} ${x}.5 ${y} ${z}.5`)
  for (const [item, shown] of items) { await say(`give ${PLAYER} ${item}`); await has('#hotbar', shown) }
  await page.keyboard.press('Digit1')
  await ticks(10)
}
const held = async (key: 'Space' | 'ShiftLeft' | 'KeyW', count: number) => { await page.keyboard.down(key); await ticks(count); await page.keyboard.up(key) }
const third = async (what: string, flag: string) => {
  await until(`the pose ${flag}`, `demo.view.timeline.at(performance.now()).flags.includes('${flag}')`)
  await page.keyboard.press('KeyV')
  await ticks(12)
  await shot(what)
  await page.keyboard.press('KeyV')
}
const step = async (what: string, does: () => Promise<unknown>) => {
  if (only && !only.includes(what)) return
  try { await does(); console.log(name, 'ok', what) } catch (error) { await shot(`failed-${what}`); failed.push(what); console.log(name, 'FAILED', what, String(error)) }
}
const failed: string[] = [], wrong: string[] = []
/** ONLY="projectiles boat" does no more than these. */
const only = process.env['ONLY']?.split(' ')

await play(async () => {
  const at = (await pose()).position, [x, y, z] = [Math.floor(at.x), Math.round(at.y), Math.floor(at.z)] as const
  await say('gamerule domobspawning false')
  await say('kill @e[type=!player]')
  await page.mouse.move(400, 350)
  await page.mouse.click(400, 350)
  await ticks(4)

  await step('pillar', async () => {
    await begin(x, y, z, ['stone 32', /Stone$/])
    await aim(x, y - 3, z)
    await page.mouse.down({ button: 'right' })
    await held('Space', 60)
    await page.mouse.up({ button: 'right' })
    await ticks(20)
    const up = (await pose()).position.y - y
    console.log(name, 'the pillar is', up)
    assert.ok(up > 2.9, `${up} up`)
    await shot('pillar')
    await say(`fill ${x} ${y} ${z} ${x} ${y + 12} ${z} air`)
  })
  await step('bridge', async () => {
    await say(`fill ${x} ${y + 5} ${z} ${x} ${y + 5} ${z} stone`)
    await begin(x, y + 6, z, ['stone 32', /Stone$/])
    await page.evaluate(() => { const { demo } = globalThis as unknown as { demo: { look: { yaw: number, pitch: number }, turnBy: (yaw: number, pitch: number) => void } }; demo.turnBy(180 - demo.look.yaw, 80 - demo.look.pitch) })
    await page.keyboard.down('ShiftLeft')
    await ticks(4)
    await page.keyboard.down('KeyS')
    await page.mouse.down({ button: 'right' })
    await ticks(120)
    await page.mouse.up({ button: 'right' })
    await page.keyboard.up('KeyS')
    await page.keyboard.up('ShiftLeft')
    const { position } = await pose()
    console.log(name, 'the bridge is', position.z - z, 'long')
    assert.ok(position.z - z > 3 && Math.abs(position.y - y - 6) < 0.1, JSON.stringify(position))
    await shot('bridge')
    await say(`fill ${x} ${y + 5} ${z} ${x} ${y + 5} ${z + 12} air`)
  })
  await step('bucket', async () => {
    await say(`fill ${x - 3} ${y - 2} ${z + 2} ${x + 3} ${y - 1} ${z + 8} water`)
    await begin(x, y, z, ['bucket', /^Bucket$/])
    await aim(x, y - 1, z + 2)
    await until('the name of the water', '/^Water/.test(document.getElementById("aim").textContent)')
    await page.mouse.click(400, 350, { button: 'right' })
    await has('#hotbar', /^Water Bucket$/)
  })
  await step('rod', async () => {
    await begin(x, y, z, ['fishing_rod', /Fishing Rod/])
    await aim(x, y, z + 6)
    await page.mouse.click(400, 350, { button: 'right' })
    await ticks(40)
    console.log(name, 'hook', await page.evaluate(() => { const { models } = (globalThis as unknown as { demo: { view: { models: { entities: Map<string, { view: { type: string, position: unknown, hooked?: boolean }, model?: { object: { visible: boolean } } }> } } } }).demo.view; return JSON.stringify([...models.entities.values()].map(({ view, model }) => [view.type, view.position, view.hooked, model?.object.visible])) }))
    await shot('rod')
    await page.mouse.click(400, 350, { button: 'right' })
  })
  await step('particles', async () => {
    await say(`setblock ${x + 2} ${y} ${z} dirt`)
    await begin(x, y, z)
    await aim(x + 2, y, z)
    await page.mouse.down()
    let most = 0
    for (let i = 0; i < 12; i++) { await ticks(2); most = Math.max(most, await particles()); if (i === 5) await shot('particles') }
    await page.mouse.up()
    console.log(name, 'particles', most)
    assert.ok(most > 0)
    await say(`setblock ${x + 2} ${y} ${z} air`)
  })
  await step('projectiles', async () => {
    for (const [type, item, bone, shown] of [['arrow', 'bow', 'body', /Bow/], ['thrown_trident', 'trident', 'pole', /Trident/]] as const) {
      for (const [yaw, pitch] of [[0, -20], [90, -35], [-130, -5]] as const) {
        await begin(x, y, z, [item, shown], ...type === 'arrow' ? [['arrow 5', /Arrow/] as [string, RegExp]] : [])
        await page.evaluate((yaw: number, pitch: number) => { const { demo } = globalThis as unknown as { demo: { look: { yaw: number, pitch: number }, turnBy: (yaw: number, pitch: number) => void } }; demo.turnBy(yaw - demo.look.yaw, pitch - demo.look.pitch) }, yaw, pitch)
        await ticks(4)
        await page.mouse.down({ button: 'right' })
        await ticks(25)
        await page.mouse.up({ button: 'right' })
        const seen = await page.evaluate(async (type: string, bone: string) => {
          type Flying = { view: { type: string, position: { x: number, y: number, z: number }, yaw: number, pitch: number }, model?: { object: { position: { x: number, y: number, z: number }, matrixWorld: object, updateWorldMatrix: (up: boolean, down: boolean) => void, getWorldPosition: (into: object) => void, clone: () => unknown }, findBone: (name: string) => { group: { getWorldQuaternion: (into: object) => void } } } }
          const { models, viewer: { camera } } = (globalThis as unknown as { demo: { view: { viewer: { camera: { position: { clone: () => Point }, quaternion: { clone: () => object } } }, models: { entities: Map<string, Flying> } } } }).demo.view
          type Point = { x: number, y: number, z: number, set: (x: number, y: number, z: number) => Point, applyQuaternion: (by: object) => Point }
          const said: Array<{ off: number, yaw: number, pitch: number, flies: number[], points: number[] }> = []
          let last: { x: number, y: number, z: number } | undefined
          for (let i = 0; i < 60; i++) {
            await new Promise(requestAnimationFrame)
            const one = [...models.entities.values()].findLast(({ view }) => view.type === type), at = one?.model?.object.position
            if (!one?.model || !at) continue
            const flown = last && [at.x - last.x, at.y - last.y, at.z - last.z], far = flown ? Math.hypot(...flown) : 0
            last = { x: at.x, y: at.y, z: at.z }
            if (!flown || far < 0.05) continue
            const turned = camera.quaternion.clone()
            one.model.object.updateWorldMatrix(true, true)
            one.model.findBone(bone).group.getWorldQuaternion(turned)
            const to = camera.position.clone().set(0, bone === 'pole' ? 1 : 0, bone === 'pole' ? 0 : -1).applyQuaternion(turned), flies = flown.map(part => part / far), points = [to.x, to.y, to.z]
            said.push({ off: Math.acos(Math.min(1, points.reduce((sum, part, i) => sum + part * flies[i]!, 0))) * 180 / Math.PI, yaw: one.view.yaw, pitch: one.view.pitch, flies, points })
          }
          return said
        }, type, bone)
        const round = (all: number[]) => all.map(part => Math.round(part * 100) / 100), offs = seen.map(({ off }) => off).sort((a, b) => a - b), middle = offs[offs.length >> 1]
        console.log(name, type, yaw, pitch, 'off by', middle, seen.filter((_, i) => i % 8 === 1).map(one => `${Math.round(one.off)} yaw ${Math.round(one.yaw)} pitch ${Math.round(one.pitch)} flies ${String(round(one.flies))} points ${String(round(one.points))}`).slice(0, 3))
        if (yaw === 90) await shot(type)
        wrong.push(...middle !== undefined && middle < 12 ? [] : [`${type} ${yaw}: ${middle}`])
        await say(`kill @e[type=${type}]`)
      }
    }
    assert.deepEqual(wrong, [])
  })
  await step('route', async () => {
    await say(`fill ${x - 9} ${y - 3} ${z + 3} ${x + 9} ${y - 1} ${z + 7} air`)
    await say(`fill ${x - 6} ${y} ${z + 9} ${x + 6} ${y} ${z + 9} stone`)
    await say(`fill ${x - 6} ${y} ${z + 13} ${x + 6} ${y + 3} ${z + 13} dirt`)
    await begin(x, y, z, ['dirt 8', /Dirt$/])
    await page.evaluate((to: { x: number, y: number, z: number }) => {
      const { demo } = globalThis as unknown as { demo: { socket: { emit: (...args: unknown[]) => void }, look: { yaw: number, pitch: number }, turnBy: (yaw: number, pitch: number) => void } }
      demo.turnBy(-demo.look.yaw, 12 - demo.look.pitch)
      demo.socket.emit('goTo', to, { x: 0, y: 1, z: 0 }, { sprint: true, jumpGaps: true, avoidEntities: true, avoidMobs: false, pourWater: false, dig: true, build: true, openDoors: true, boats: true, fly: true, glide: true, maxDrop: 3 })
    }, { x, y: y - 1, z: z + 17 })
    await until('the way', 'demo.view.route?.path.length > 5')
    // from the side
    await page.evaluate(() => { document.exitPointerLock(); document.querySelector<HTMLElement>('[data-mode=walk]')!.click() })
    await page.mouse.move(300, 300)
    await page.mouse.down({ button: 'right' })
    await page.mouse.move(520, 340)
    await page.mouse.up({ button: 'right' })
    await ticks(2)
    await shot('route')
    await page.click('[data-mode=first]')
    await page.mouse.move(400, 350)
    await page.mouse.click(400, 350)
    await until('the mouse to be taken', 'document.pointerLockElement !== null')
    console.log(name, 'moves', await page.evaluate(() => [...new Set((globalThis as unknown as Demo).demo.view.route!.path.flatMap(({ move, breaks, places }) => [move, ...breaks.length ? ['breaks'] : [], ...places.length ? ['places'] : []]))]))
    await until('the end of the way', '/^Got to/.test(document.getElementById("walk").textContent)', 30_000)
    await say(`fill ${x - 6} ${y} ${z + 9} ${x + 6} ${y + 3} ${z + 13} air`)
    await say(`fill ${x - 9} ${y - 3} ${z + 3} ${x + 9} ${y - 1} ${z + 7} stone`)
  })
  await step('swimming', async () => {
    await say(`fill ${x - 3} ${y - 3} ${z + 2} ${x + 3} ${y - 1} ${z + 14} water`)
    await begin(x, y - 3, z + 3)
    await page.evaluate(() => { const { demo } = globalThis as unknown as { demo: { look: { yaw: number, pitch: number }, turnBy: (yaw: number, pitch: number) => void } }; demo.turnBy(-demo.look.yaw, 5 - demo.look.pitch) })
    await page.keyboard.down('KeyR')
    await page.keyboard.down('KeyW')
    await third('swimming', 'swimming')
    await page.keyboard.up('KeyW')
    await page.keyboard.up('KeyR')
  })
  await step('boat', async () => {
    await say(`fill ${x - 3} ${y - 3} ${z + 2} ${x + 3} ${y - 1} ${z + 14} stone`)
    await begin(x, y, z)
    await say(`summon boat ${x} ${y} ${z + 2}`)
    await ticks(10)
    await aim(x, y - 0.3, z + 2)
    await page.mouse.click(400, 350, { button: 'right' })
    await third('boat', 'riding')
    // it is turned the way that it goes
    const before = await pose()
    await held('KeyW', 30)
    const after = await pose(), went = Math.atan2(-(after.position.x - before.position.x), after.position.z - before.position.z) * 180 / Math.PI
    console.log(name, 'the boat went to', went, 'and is turned to', after.vehicle?.yaw)
    assert.ok(Math.cos((went - after.vehicle!.yaw + 90) * Math.PI / 180) > 0.8)
    await held('ShiftLeft', 6)
    await say('kill @e[type=boat]')
  })
  await step('gliding', async () => {
    await say(`replaceitem entity ${PLAYER} slot.armor.chest 0 elytra`)
    await say(`tp ${PLAYER} ${x}.5 ${y + 60} ${z}.5`)
    await ticks(12)
    await held('Space', 3)
    await third('gliding', 'gliding')
  })
  await step('credits', async () => {
    await say(`effect ${PLAYER} slow_falling 60 0 true`)
    await say(`execute in the_end run tp ${PLAYER} 100 70 0`)
    await until('the End', 'demo.view.timeline.at(performance.now())?.position.y > 55', 30_000)
    await ticks(40)
    await say('execute in the_end run fill 97 50 -3 103 50 3 end_portal')
    await say(`execute in the_end run tp ${PLAYER} 100.5 50.2 0.5`)
    await until('the credits', '!document.getElementById("credits").hidden', 30_000)
    await shot('credits')
    await page.click('#leave-credits')
    await until('the credits to go', 'document.getElementById("credits").hidden')
    await until('the world', `demo.view.timeline.at(performance.now())?.position.y < ${y + 5}`, 30_000)
    await ticks(40)
    await opened('Inventory', () => page.keyboard.press('KeyE'))
    await closed()
    await say(`effect ${PLAYER} clear`)
    await say(`replaceitem entity ${PLAYER} slot.armor.chest 0 elytra`)
    await say(`tp ${PLAYER} ~ ~60 ~`)
    await ticks(12)
    await held('Space', 3)
    await until('the gliding', 'demo.view.timeline.at(performance.now())?.flags.includes("gliding")')
    await say(`tp ${PLAYER} ${x}.5 ${y} ${z}.5`)
  })
  await step('boss', async () => {
    await say('difficulty easy')
    await say(`effect ${PLAYER} resistance 9999 255 true`)
    await say(`execute in the_end run tp ${PLAYER} 6 70 6`)
    await until('the bar of the dragon', '/^Ender Dragon/.test(document.querySelector("#bosses li")?.textContent)', 30_000)
    await until('its breath on the ground', 'demo.view.models.clouds().length > 0', 60_000)
    const { x: cx, y: cy, z: cz } = await page.evaluate(() => (globalThis as unknown as { demo: { view: { models: { clouds: () => Array<{ position: { x: number, y: number, z: number } }> } } } }).demo.view.models.clouds()[0]!.position)
    await say(`execute in the_end run tp ${PLAYER} ${cx} ${cy + 3} ${cz - 9}`)
    await aim(cx, cy, cz)
    await ticks(20)
    await aim(cx, cy, cz)
    console.log(name, 'particles of the cloud', await particles())
    await shot('boss')
    assert.ok(await particles() > 50)
    await say(`execute in overworld run tp ${PLAYER} ${x} ${y} ${z}`)
    await until('no bar', 'document.querySelectorAll("#bosses li").length === 0')
    await say('difficulty peaceful')
  })
  await ticks(60)
  await page.evaluate(() => { document.exitPointerLock() })
  await step('enchanting', async () => {
    await say(`xp 40L ${PLAYER}`)
    await begin(x, y, z, ['iron_sword 1', /Iron Sword/], ['lapis_lazuli 3', /Lapis/])
    await say(`setblock ${x + 2} ${y} ${z} enchanting_table`)
    await ticks(6)
    await opened('Enchanting Table', () => use(x + 2, y, z))
    for (const item of [/Iron Sword/, /Lapis/]) {
      await page.keyboard.down('Shift')
      await press('#own', item)
      await page.keyboard.up('Shift')
    }
    await until('what the offers give', 'document.querySelectorAll("#choices small").length === 3')
    console.log(name, await page.$$eval('#choices button', all => all.map(one => one.textContent)))
    await shot('offers')
    await page.$eval('#choices button', one => { (one as HTMLElement).click() })
    await until('the enchantment', 'document.querySelector("#station .slot.enchanted")')
    // the window gets smaller without the offers
    await until('the offers to go', '!document.querySelector("#choices button")')
    await ticks(4)
    const { x: left, y: top } = await page.$eval('#station .slot.enchanted', one => { const { left, top } = one.getBoundingClientRect(); return { x: left + 10, y: top + 10 } })
    await page.mouse.move(left, top)
    console.log(name, await page.$eval('#station .slot.enchanted', one => one.getAttribute('data-tip')))
    await until('the tooltip', 'document.getElementById("tip").matches(":popover-open") && document.getElementById("tip").textContent.includes("\\n")')
    console.log(name, JSON.stringify(await text('#tip')))
    await shot('tooltip')
    await page.keyboard.down('Shift')
    await press('#station', /Iron Sword/)
    await page.keyboard.up('Shift')
    await has('#own', /Iron Sword/)
    await closed()
    await say(`setblock ${x + 2} ${y} ${z} grindstone`)
    await ticks(6)
    await opened('Grindstone', () => use(x + 2, y, z))
    await page.keyboard.down('Shift')
    await press('#own', /Iron Sword/)
    await page.keyboard.up('Shift')
    await until('the result', '/Iron Sword/.test(document.getElementById("take-result").dataset.tip)')
    await shot('grindstone')
    await closed()
  })
  assert.deepEqual([failed, await text('#problems'), errors], [[], '0', []])
})
