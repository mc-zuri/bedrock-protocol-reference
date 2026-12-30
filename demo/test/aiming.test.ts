import assert from 'node:assert/strict'
import { test } from 'node:test'
import { building } from '../../test/support/building.ts'
import { entityOf } from '../../test/support/fake.ts'
import { Aiming } from '../server/aiming.ts'
import type { Tell } from '../server/feed.ts'
import type { Aim } from '../shared/messages.ts'

test('the page hears what the crosshair is on, once, and how far it is broken', () => {
  const { client, set } = building({}), said: Array<Aim | null> = [], aiming = new Aiming(client, ((_name: string, aim: Aim | null) => { said.push(aim) }) as unknown as Tell)
  const { x, y, z } = client.player.position, at = { x: Math.floor(x), y: Math.floor(y + 0.01), z: Math.floor(z) + 2 }
  const next = () => { aiming.tick(); return said.splice(0) }
  client.input.look(-90, 0)
  assert.deepEqual([next(), next()], [[null], []])
  set(at, { name: 'stone', states: {} })
  client.input.lookAt({ x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 })
  const [stone] = next()
  assert.deepEqual([stone?.label, stone?.block, stone?.broken, stone?.takes], ['Stone', { at, boxes: [[0, 0, 0, 1, 1, 1]] }, undefined, 7.5])
  client.input.attack(true)
  const first = next()[0]!.broken!, second = next()[0]!.broken!
  assert.ok(first > 0 && second > first, `${first} ${second}`)
  // let go, it begins again
  client.input.attack(false)
  assert.equal(next()[0]!.broken, undefined)
  aiming.forget()
  assert.equal(next().length, 1)
  client.state.player.gameMode = 'creative'
  assert.equal(next()[0]!.takes, 0)
  client.state.player.gameMode = 'survival'
  const cow = entityOf('cow', 50n)
  cow.position = { x: at.x + 0.5, y: at.y, z: at.z - 0.8 }
  cow.metadata.set('boundingbox_width', 0.9).set('boundingbox_height', 1.3)
  client.state.entities.set(5n, cow)
  assert.deepEqual(next(), [{ label: 'Cow' }])
})
