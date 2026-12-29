import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FURNACE } from '../actions/slots.ts'
import { settled } from '../client/clock.ts'
import { FurnaceProperty } from '../protocol/enums.ts'
import { own } from '../state/inventory.ts'
import { EMPTY, playing, stack } from '../../test/support/fake.ts'

function furnace (window: 'furnace' | 'smoker', items: Parameters<typeof playing>[1]) {
  const all = playing(window, items), { connection } = all
  const burns = async (time: number, lasts: number) => {
    for (const [property, value] of [[FurnaceProperty.LitTime, time], [FurnaceProperty.LitDuration, lasts]]) connection.receive('container_set_data', { window_id: 5, property, value })
    await settled()
  }
  const done = async (count: number) => { connection.receive('inventory_slot', { window_id: 5, slot: FURNACE.output.slot, item: stack('stick', count, 60) }); await settled() }
  /** It has begun to burn the last of its fuel. */
  const takesFuel = async () => { connection.receive('inventory_slot', { window_id: 5, slot: FURNACE.fuel.slot, item: EMPTY }); await settled() }
  return { ...all, burns, done, takesFuel, screen: all.client.screen('furnace') }
}

test('takes as much fuel as it needs, and waits until all is done', async () => {
  const { screen, at, burns, done, takesFuel } = furnace('furnace', [[own(0), { name: 'beef', count: 20 }], [own(1), { name: 'coal', count: 5 }]])
  const smelted = screen.smelt({ item: 'beef', fuel: 'coal', count: 20 })
  let ended = false
  void smelted.then(() => { ended = true })
  await settled()
  assert.deepEqual([screen.input?.count, screen.fuel?.count], [20, 1])
  await takesFuel()
  await burns(1600, 1600)
  assert.deepEqual([screen.fuel?.count, at(own(1)), screen.burnTime], [2, '2 coal', 1600])
  await done(19)
  assert.equal(ended, false)
  await done(20)
  assert.equal((await smelted).item.count, 20)
  assert.equal(screen.output, undefined)
})

test('the fuel that is in the slot counts', async () => {
  const { screen, at, burns, done } = furnace('furnace', [[own(0), { name: 'beef', count: 30 }], [own(1), { name: 'coal', count: 5 }], [FURNACE.fuel, { name: 'coal', count: 2 }]])
  const smelted = screen.smelt({ item: 'beef', fuel: 'coal', count: 30 })
  await settled()
  await burns(1600, 1600)
  assert.deepEqual([screen.fuel?.count, at(own(1))], [3, '4 coal'])
  await done(30)
  await smelted
})

test('another fuel burns: puts one in, and what lacks when that one burns', async () => {
  const { screen, clock, at, burns, done, takesFuel } = furnace('furnace', [[own(0), { name: 'beef', count: 20 }], [own(1), { name: 'coal', count: 5 }]])
  await burns(300, 300)
  const smelted = screen.smelt({ item: 'beef', fuel: 'coal', count: 20 })
  await settled()
  assert.equal(at(own(1)), '4 coal')
  await takesFuel()
  await burns(1600, 1600)
  await done(9)
  await burns(0, 0)
  await clock.tick(25)
  assert.equal(at(own(1)), '3 coal')
  await takesFuel()
  await burns(1600, 1600)
  assert.equal(at(own(1)), '2 coal')
  await done(20)
  assert.equal((await smelted).item.count, 20)
})

test('takes no fuel when there is enough, and leaves what was done before', async () => {
  const { screen, at, burns, done } = furnace('smoker', [[own(0), { name: 'beef', count: 1 }], [own(1), { name: 'coal', count: 5 }], [FURNACE.output, { name: 'stick', count: 3 }]])
  await burns(500, 800)
  const smelted = screen.smelt({ item: 'beef', fuel: 'coal' })
  await settled()
  await done(4)
  assert.equal((await smelted).item.count, 1)
  assert.deepEqual([at(FURNACE.output), at(own(1))], ['3 stick', '5 coal'])
})

test('without fuel: not longer than the limit, and an error when it is out', async () => {
  const { screen, clock, done } = furnace('smoker', [[own(0), { name: 'beef', count: 4 }]])
  const late = assert.rejects(screen.smelt({ item: 'beef', count: 1, ticks: 9 }), /9 ticks/)
  await settled()
  await clock.tick(9)
  await late
  const out = assert.rejects(screen.smelt({ item: 'beef', count: 3 }), { code: 'not_possible', message: 'The furnace is out: 1 of 3 are done' })
  await settled()
  await done(1)
  await clock.tick(30)
  await out
})

test('by hand', async () => {
  const { screen, clock, connection, at, done } = furnace('furnace', [[own(0), { name: 'beef', count: 4 }], [own(1), { name: 'coal', count: 5 }]])
  assert.deepEqual([await screen.putInput('beef', 3), await screen.putFuel('coal')], [3, 5])
  assert.deepEqual([(await screen.takeInput(1)).item.count, (await screen.takeFuel()).item.count, screen.input?.count, screen.fuel], [1, 5, 2, undefined])
  assert.equal(at(own(0)), '2 beef')
  connection.receive('container_set_data', { window_id: 5, property: FurnaceProperty.TickCount, value: 50 })
  assert.deepEqual([screen.progress, screen.burnTime], [0.25, 0])
  await done(2)
  await screen.waitForOutput()
  const out = assert.rejects(screen.waitForOutput(3), { code: 'not_possible', message: 'The furnace is out: 2 of 3 are done' })
  await clock.tick(30)
  await out
  assert.deepEqual([(await screen.takeOutput(1)).item.count, screen.output?.count], [1, 1])
})
