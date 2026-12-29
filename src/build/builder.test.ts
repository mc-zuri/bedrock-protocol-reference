import assert from 'node:assert/strict'
import { suite, test } from 'node:test'
import { building } from '../../test/support/building.ts'
import { builderOf, scene } from '../../test/support/scene.ts'
import { entityOf } from '../../test/support/fake.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { blockKey, columnAt } from '../state/world.ts'
import { Site, type Placement } from './placement.ts'
import { matches } from './rules.ts'
import type { Structure } from './structure.ts'

type Game = ReturnType<typeof building>
const at = { x: 3, y: 101, z: 3 }

/** What is not as in the building. */
const wrong = (game: Game, structure: Structure, placement: Placement = { at }) => new Site(structure, placement).parts().filter(({ at: cell, block }) => { const there = game.kindAt(cell); return !matches(block, there) && !(block.name === 'air' && there.name === 'air') }).map(({ block }) => block.name)
const itemsOf = (structure: Structure) => Object.fromEntries(structure.materials().map(({ name, count }) => [name, count]))
/** A building of some blocks, each at `x y z`. */
function of (blocks: Record<string, string | [string, Record<string, string | number>]>, size: Vec3, version = '1.21.42'): Structure {
  const { put, fill, take } = builderOf(version)
  fill({ x: 0, y: 0, z: 0 }, { x: size.x - 1, y: size.y - 1, z: size.z - 1 }, 'air')
  for (const [cell, block] of Object.entries(blocks)) { const [x, y, z] = cell.split(' ').map(Number) as [number, number, number], [name, more] = typeof block === 'string' ? [block, {}] : block; put({ x, y, z }, name, { more }) }
  return take(size)
}

suite('builds a scene with doors, a bed and redstone', () => {
  for (const version of ['1.16.201', '1.26.70']) test(version, async () => {
    const structure = scene(version), game = building({ ...itemsOf(structure), dirt: 64, iron_pickaxe: 1 }, version)
    const { skipped } = await game.build(structure, { at })
    assert.deepEqual([skipped, wrong(game, structure)], [[], []])
    assert.equal(game.client.inventory.count('wooden_door'), 0)
  })
})

test('builds at the border of what the server has sent', async () => {
  const game = building({ stone: 1 })
  assert.equal((await game.build(of({ '0 0 0': 'stone' }, { x: 1, y: 1, z: 1 }), { at: { x: 30, y: 101, z: 3 } })).placed, 1)
})

test('begins only with all that it takes', async () => {
  const game = building({ stone: 1 })
  await assert.rejects(game.build(of({ '0 0 0': 'stone', '1 0 0': 'stone' }, { x: 2, y: 1, z: 1 }), { at }), { name: 'MissingItemsError', missing: [{ name: 'stone', items: ['stone'], count: 1 }] })
  assert.deepEqual(game.placed, [])
})

test('clears what is in the way, and says how far it is', async () => {
  const game = building({ stone: 2 }), structure = of({ '0 0 0': 'stone', '1 0 0': 'stone' }, { x: 2, y: 2, z: 1 }), told: number[] = []
  game.update(at, 'dirt')
  game.update({ ...at, y: at.y + 1 }, 'dirt')
  game.client.events.on('buildProgress', ({ done, total }) => { told.push(done); assert.equal(total, 4) })
  assert.deepEqual(await game.build(structure, { at }), { placed: 2, broken: 2, skipped: [], left: [] })
  assert.deepEqual([wrong(game, structure), [...new Set(told)]], [[], [1, 2, 3, 4]])
})

test('leaves out what nobody can place, and what the server refuses', async () => {
  const structure = of({ '0 0 0': 'water', '1 0 0': 'stone', '3 0 0': 'dirt' }, { x: 4, y: 1, z: 1 }), game = building({ stone: 4, dirt: 4 }, '1.21.42', new Set([`${at.x + 1} 1 ${at.z}`]))
  const { placed, skipped } = await game.build(structure, { at })
  assert.equal(placed, 1)
  assert.deepEqual(skipped.map(({ block, position, why }) => [block, position.x, why.replace(/\d+ ticks/, 'n ticks')]), [['water', at.x, 'nobody places it with one item'], ['stone', at.x + 1, `Waited n ticks for a block at ${at.x + 1} 101 ${at.z}`]])
})

test('takes no scaffold: what hangs in the air stays out', async () => {
  const game = building({ stone: 1 }), { skipped } = await game.build(of({ '0 2 0': 'stone' }, { x: 1, y: 3, z: 1 }), { at })
  assert.match(skipped[0]!.why, /takes a scaffold/)
})

test('builds in the air with a scaffold, and takes that away', async () => {
  const structure = of({ '0 5 0': 'stone', '1 5 0': 'stone' }, { x: 2, y: 6, z: 1 }), game = building({ stone: 2, dirt: 32 })
  assert.deepEqual((await game.build(structure, { at })).skipped, [])
  assert.deepEqual(wrong(game, structure), [])
  assert.ok(game.placed.some(block => block.endsWith('dirt')))
})

test('goes on after a stop', async () => {
  const structure = of({ '0 0 0': 'stone', '1 0 0': 'stone', '2 0 0': 'stone', '0 3 0': 'stone' }, { x: 3, y: 4, z: 1 }), game = building({ stone: 4, dirt: 32 }), stop = new AbortController()
  let left: Vec3[] = []
  const off = game.client.events.on('buildProgress', ({ scaffold }) => { left = scaffold; if (scaffold.length) stop.abort() })
  await assert.rejects(game.build(structure, { at, signal: stop.signal }), { code: 'cancelled' })
  off()
  assert.ok(left.length)
  assert.deepEqual((await game.build(structure, { at, left })).skipped, [])
  assert.deepEqual(wrong(game, structure), [])
})

test('ends when its time is over', async () => {
  const game = building({ stone: 2, oak_stairs: 1 })
  await assert.rejects(game.build(of({ '0 0 0': 'stone', '1 0 0': ['oak_stairs', { weirdo_direction: 2 }] }, { x: 2, y: 1, z: 1 }), { at, ticks: 1 }), { code: 'timeout' })
})

suite('what may happen on the way', () => {
  /** Somebody is in the cell, or it is a cow. */
  const cow = (game: Game, id: bigint, { x, y, z }: Vec3, size: number) => { game.state.entities.set(id, entityOf('minecraft:cow', id, { position: { x: x + 0.5, y, z: z + 0.5 }, metadata: new Map<string, unknown>([['boundingbox_width', size], ['boundingbox_height', size]]) })) }
  const cage = (game: Game) => { for (let x = -2; x < 3; x++) for (let z = -2; z < 3; z++) for (let y = 1; y < 5; y++) if (Math.max(Math.abs(x), Math.abs(z)) === 2 || y === 4) game.put({ x, y: 100 + y, z }, 'bedrock') }

  test('nobody clicks through a cow: it goes elsewhere', async () => {
    const structure = of({ '0 0 0': 'stone' }, { x: 1, y: 1, z: 1 }), game = building({ stone: 1 })
    let was = false
    const { placed } = await game.build(structure, { at }, tick => {
      // it comes when the player has seen where to click
      if (tick === 0) cow(game, 50n, { ...at, x: at.x - 1, z: at.z - 1 }, 1.4)
      was ||= game.state.entities.has(50n)
      if (tick === 60) game.state.entities.delete(50n)
    })
    assert.deepEqual([placed, was], [1, true])
  })

  test('nor on a scaffold', async () => {
    const structure = of({ '0 3 0': 'stone' }, { x: 1, y: 4, z: 1 }), game = building({ stone: 1, dirt: 20 })
    const { skipped } = await game.build(structure, { at }, tick => {
      if (tick === 0) cow(game, 50n, { ...at, x: at.x - 1, z: at.z - 1 }, 1.4)
      if (tick === 60) game.state.entities.delete(50n)
    })
    assert.deepEqual([skipped, wrong(game, structure)], [[], []])
  })

  test('says so when there is no place to do it from', async () => {
    const structure = of({ '0 0 0': 'stone' }, { x: 1, y: 1, z: 1 }), game = building({ stone: 1 }), far = { x: 9, y: 101, z: 9 }
    cage(game)
    const { skipped } = await game.build(structure, { at: far })
    assert.deepEqual(skipped.map(({ why }) => why), ['there is no place to do it from'])
  })

  test('nor for its scaffold', async () => {
    const structure = of({ '0 2 0': 'stone' }, { x: 1, y: 3, z: 1 }), game = building({ stone: 1, dirt: 2 }), far = { x: 9, y: 101, z: 9 }
    cage(game)
    const { skipped } = await game.build(structure, { at: far })
    assert.deepEqual(skipped.map(({ why }) => why), ['there is no place to put a scaffold from'])
  })

  test('nor where the server lets no scaffold be', async () => {
    const structure = of({ '0 2 0': 'torch' }, { x: 1, y: 3, z: 1 }), game = building({ torch: 1, dirt: 20 }, '1.21.42', new Set([`${at.x} 1 ${at.z}`]))
    const { skipped } = await game.build(structure, { at })
    assert.deepEqual(skipped.map(({ why }) => why), ['there is no room for a scaffold under it'])
  })

  test('nor over what is still open', async () => {
    const structure = of({ '0 0 0': 'oak_planks', '0 2 0': 'torch' }, { x: 1, y: 3, z: 1 }), game = building({ torch: 1, oak_planks: 1, dirt: 20 })
    await assert.rejects(game.build(structure, { at }, tick => { if (tick === 0) game.state.inventory.apply([...game.state.inventory.slots].filter(([, item]) => item?.name === 'oak_planks').map(([slot]) => [slot, undefined])) }), { name: 'MissingItemsError' })
    assert.ok(!game.placed.length)
  })

  test('what stands on a block that is missing waits for that', async () => {
    const structure = of({ '0 0 0': 'oak_planks', '0 1 0': 'torch' }, { x: 1, y: 2, z: 1 }), game = building({ torch: 1, dirt: 20 }), chest = { x: -2, y: 101, z: 0 }
    game.put(chest, 'chest')
    game.chests.set(blockKey(chest), {})
    await assert.rejects(game.build(structure, { at, chests: [chest] }), { name: 'MissingItemsError' })
    assert.ok(!game.placed.length)
  })

  test('a place where something comes in between is no place for a block either', async () => {
    const game = building({ stone: 1 })
    void game.client.internals.turns.take(async wait => { await game.client.wait(1, wait); for (const x of [1, 2]) for (const z of [1, 2]) for (const y of [1, 2]) game.put({ x, y: 100 + y, z }, 'glass') })
    assert.equal((await game.build(of({ '0 0 0': 'stone' }, { x: 1, y: 1, z: 1 }), { at })).placed, 1)
  })

  test('also while it sneaks to build on a chest', async () => {
    const game = building({ stone: 1 }), chest = { x: 2, y: 101, z: 2 }
    let sneaks = 0
    game.put(chest, 'chest')
    const { placed } = await game.build(of({ '0 0 0': 'stone' }, { x: 1, y: 1, z: 1 }), { at: { x: 2, y: 102, z: 2 } }, () => { if (game.state.input.held.sneak && !sneaks++) game.put({ x: 1, y: 102, z: 1 }, 'glass') })
    assert.deepEqual([placed, sneaks > 0], [1, true])
  })

  test('leaves a scaffold that does not break', async () => {
    const game = building({ stone: 1 }, '1.21.42', new Set([`${at.x} 1 ${at.z}`]))
    game.put(at, 'dirt')
    assert.deepEqual(await game.build(of({ '0 0 0': 'stone' }, { x: 1, y: 1, z: 1 }), { at: { ...at, x: at.x + 1 }, left: [at] }), { placed: 1, broken: 0, skipped: [], left: [at] })
  })

  test('takes the right tool, and goes elsewhere when something comes in between', async () => {
    const structure = of({}, { x: 1, y: 1, z: 1 }), game = building({ dirt: 1, iron_pickaxe: 1 })
    game.update(at, 'stone')
    // after it has seen the block, and before its turn: something in between
    void game.client.internals.turns.take(async wait => { await game.client.wait(1, wait); for (const x of [1, 2]) for (const z of [1, 2]) for (const y of [1, 2]) game.put({ x, y: 100 + y, z }, 'glass') })
    const { broken } = await game.build(structure, { at })
    assert.equal(broken, 1)
    assert.equal(game.client.player.equipment.mainhand?.name, 'iron_pickaxe')
  })

  test('breaks what the server has made another block of, and gives up in the end', async () => {
    const structure = of({ '0 0 0': ['oak_stairs', { weirdo_direction: 0 }] }, { x: 1, y: 1, z: 1 }), game = building({ oak_stairs: 8 })
    game.client.events.on('blockChange', ({ block }) => { if (block?.name === 'oak_stairs' && block.states['weirdo_direction'] === 0) game.set(at, { name: 'oak_stairs', states: { ...block.states, weirdo_direction: 1 } }) })
    const { skipped, broken } = await game.build(structure, { at })
    assert.match(skipped[0]!.why, /makes another block of it/)
    assert.ok(broken > 2)
  })

  test('closes what a click has opened', async () => {
    const game = building({ stone: 1 })
    game.state.screen.window = { id: 5, type: 'container', data: {}, filled: true }
    assert.equal((await game.build(of({ '0 0 0': 'stone' }, { x: 1, y: 1, z: 1 }), { at })).placed, 1)
    assert.equal(game.state.screen.window, undefined)
  })

  for (const waits of [0, 40]) test(`goes to the middle of its cell when it does not see it from its edge, and gives it up when it does not from there: ${waits}`, async () => {
    const game = building({ stone: 1 }), site = { ...at, x: at.x + 5 }, wall = [-1, 0, 1].flatMap(x => [-1, 0, 1].flatMap(z => [0, 1].map(y => ({ x: site.x + x, y: site.y + y, z: site.z + z })))).filter(({ x, y, z }) => x !== site.x || z !== site.z || y !== site.y)
    let ended = 0, sneaks = 0
    game.client.events.on('pathChange', ({ path }) => { if (!path.length && !ended++) for (const cell of wall) game.put(cell, 'glass') })
    const { placed } = await game.build(of({ '0 0 0': 'stone' }, { x: 1, y: 1, z: 1 }), { at: site }, () => { if (ended && game.state.input.held.sneak) sneaks = 1; if (sneaks && sneaks++ > waits) for (const cell of wall) game.put(cell, 'air') })
    assert.equal(placed, waits ? 0 : 1)
  })
})

suite('a site that the server has not sent', () => {
  const structure = of({ '0 0 0': 'stone' }, { x: 1, y: 1, z: 1 }), far = { x: 40, y: 101, z: 3 }

  test('is built when it comes', async () => {
    const game = building({ stone: 1 })
    const { placed } = await game.build(structure, { at: far }, () => {
      if (game.client.player.position.x < 15 || game.state.world.columns.has('2 0')) return
      for (const x of [2, 3]) for (const z of [-1, 0, 1]) columnAt(game.state.world, x, z)
      for (let x = 32; x < 64; x++) for (let z = -16; z < 32; z++) game.put({ x, y: 100, z }, 'stone')
    })
    assert.equal(placed, 1)
  })

  test('is left out when it does not', async () => {
    const game = building({ stone: 1 }), { skipped } = await game.build(structure, { at: far })
    assert.deepEqual(skipped.map(({ why }) => why), ['the server has not sent it'])
  })
})

test('a stop ends it while the hands work', async () => {
  const cases = [[of({}, { x: 1, y: 1, z: 1 }), 'stone', {}, '1.21.42'], [of({ '0 0 0': 'standing_sign' }, { x: 1, y: 1, z: 1 }, '1.16.201'), 'air', { oak_sign: 1 }, '1.16.201']] as const
  for (const [structure, there, items, version] of cases) {
    const game = building(items, version), stop = new AbortController()
    let since = 0
    game.update(at, there)
    await assert.rejects(game.build(structure, { at, signal: stop.signal }, tick => { if (game.placed.length) since++; if (since === 5 || tick === 30) stop.abort() }), { code: 'cancelled' })
  }
})

test('a stop ends it wherever it is', async () => {
  const structure = of({ '0 0 0': 'stone' }, { x: 1, y: 1, z: 1 })
  for (const [far, ticks] of [[{ ...at, x: 14 }, 20], [{ ...at, x: 40 }, 20]] as const) {
    const game = building({ stone: 1 }), stop = new AbortController()
    await assert.rejects(game.build(structure, { at: far, signal: stop.signal }, tick => { if (tick === ticks) stop.abort() }), { code: 'cancelled' })
  }
})
