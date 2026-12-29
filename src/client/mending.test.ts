import assert from 'node:assert/strict'
import { test } from 'node:test'
import { building } from '../../test/support/building.ts'
import { compounds, int, root, short } from '../protocol/nbt.ts'
import { own } from '../state/inventory.ts'
import { blockKey } from '../state/world.ts'
import type { MendOptions } from './mending.ts'

const CHEST = 'armor 1', chest = { x: 2, y: 101, z: 0 }
const elytra = (damage: number, stackId: number, mending = true) => ({ name: 'elytra', count: 1, metadata: 0, stackId, nbt: root({ Damage: int(damage), ...mending && { ench: compounds([{ id: short(26), lvl: short(1) }]) } }) })
const damageOf = (item: { nbt?: unknown } | undefined) => (item?.nbt as { value: { Damage: { value: number } } } | undefined)?.value.Damage.value

/** A player with bottles; each thrown one gives back `gives` to what it wears, and a farm so much in every tick. */
function mending (bottles: number, gives = 100, farmed = 0) {
  const game = building({ experience_bottle: bottles, elytra: 0 }), { client, state: { inventory }, clock, connection } = game, thrown: number[] = []
  if (!bottles) inventory.slots.clear()
  const repair = (by: number) => {
    const item = inventory.slots.get(CHEST)
    if (item?.name === 'elytra' && by) inventory.apply([[CHEST, elytra(Math.max(0, damageOf(item)! - by), item.stackId!)]])
  }
  const send = connection.queue.bind(connection)
  connection.queue = (name, params) => {
    const hand = client.player.equipment.mainhand, { selected } = client.player
    send(name, params)
    const use = (params as { transaction?: { transaction_type: string, transaction_data: { action_type: string } } }).transaction
    if (name !== 'inventory_transaction' || use?.transaction_type !== 'item_use' || use.transaction_data.action_type !== 'click_air' || hand?.name !== 'experience_bottle') return
    thrown.push(client.player.selected)
    queueMicrotask(() => {
      inventory.apply([[`inventory ${selected}`, hand.count > 1 ? { ...hand, count: hand.count - 1 } : undefined]])
      repair(gives)
    })
  }
  const mend = async (options?: MendOptions) => {
    let ended = false
    const going = client.player.mendElytras(options).finally(() => { ended = true })
    going.catch(() => {})
    for (let tick = 0; tick < 3000 && !ended; tick++) {
      repair(farmed)
      await new Promise(setImmediate)
      await clock.tick()
    }
    return await going
  }
  return { ...game, inventory, mend, thrown }
}

test('it repairs what it wears and what it has, and throws no more than it takes', async () => {
  const { mend, inventory, thrown, state } = mending(9)
  assert.deepEqual(await mend(), { mended: 0, damaged: 0 })
  inventory.apply([[CHEST, elytra(250, 50)], ['inventory 20', elytra(150, 51)], ['inventory 21', elytra(90, 52, false)], ['inventory 22', { name: 'elytra', count: 1, metadata: 0, stackId: 53 }]])
  assert.deepEqual(await mend(), { mended: 400, damaged: 0 })
  assert.deepEqual([thrown.length, state.input.camera.pitch, damageOf(inventory.slots.get('inventory 21'))], [5, 90, 90])
})

test('it ends when there are no more bottles, or they do nothing', async () => {
  const { mend, inventory, thrown } = mending(2)
  inventory.apply([['inventory 20', elytra(250, 50)]])
  assert.deepEqual([await mend(), thrown.length], [{ mended: 200, damaged: 1 }, 2])
  await assert.rejects(mend(), { code: 'not_possible' })
  const lost = mending(9, 0)
  lost.inventory.apply([[CHEST, elytra(250, 50)]])
  assert.deepEqual([await lost.mend(), lost.thrown.length], [{ mended: 0, damaged: 1 }, 3])
  await assert.rejects(lost.mend({ signal: AbortSignal.abort() }), { code: 'cancelled' })
  const stop = new AbortController(), going = lost.mend({ signal: stop.signal })
  setTimeout(() => { stop.abort() }, 5)
  await assert.rejects(going, { code: 'cancelled' })
})

test('the bottles come from a chest, or the experience from a farm', async () => {
  const { mend, inventory, chests, put, thrown } = mending(0)
  inventory.apply([[CHEST, elytra(250, 50)]])
  put(chest, 'chest')
  chests.set(blockKey(chest), {})
  await assert.rejects(mend({ chest }), { code: 'not_possible' })
  chests.set(blockKey(chest), { experience_bottle: 30 })
  assert.deepEqual([await mend({ chest }), thrown.length], [{ mended: 250, damaged: 0 }, 3])
  assert.equal(inventory.count('experience_bottle'), Math.ceil(250 / 14) - 3)
  // they were not enough: more of them come
  const more = mending(0, 5)
  more.inventory.apply([[CHEST, elytra(42, 50)]])
  more.put(chest, 'chest')
  more.chests.set(blockKey(chest), { experience_bottle: 30 })
  assert.deepEqual([await more.mend({ chest }), more.thrown.length], [{ mended: 42, damaged: 0 }, 9])
  const farm = mending(0, 0, 10), none = mending(0)
  for (const one of [farm, none]) one.inventory.apply([[CHEST, elytra(250, 50)]])
  assert.deepEqual([await farm.mend({ farm: true }), await none.mend({ farm: true })], [{ mended: 250, damaged: 0 }, { mended: 0, damaged: 1 }])
  assert.equal(farm.inventory.at(own(0)), undefined)
})
