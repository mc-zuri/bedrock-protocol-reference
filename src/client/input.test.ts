import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ControlKey } from '../state/input.ts'
import { joined } from '../../test/support/fake.ts'

test('input updates keys, look, and frame/tick hooks without sending mid-tick packets', async () => {
  const { connection, clock, client } = joined()
  const events: string[] = []
  const stopFrame = client.input.onFrame(dt => {
    events.push(`frame:${dt}`)
    client.input.turnBy(10, -5)
  })
  const stopTick = client.input.onTick(() => {
    events.push(`tick:${client.state.input.camera.yaw}`)
  })

  client.input.setKey(ControlKey.Forward, true)
  client.input.lookAt({ x: 0.5, y: 101.62, z: 9 })
  assert.deepEqual([client.state.player.rotation.yaw + 0, connection.names()], [0, []])

  await clock.frame(16)
  assert.deepEqual([client.state.player.rotation.yaw, client.state.player.rotation.pitch, connection.names()], [10, -5, []])

  await clock.tick()
  assert.deepEqual(events, ['frame:16', 'tick:10'])

  client.input.clearKeys()
  assert.equal(client.state.input.held.forward, false)
  stopFrame()
  stopTick()
})

test('looks from the eyes, which are lower while the player sneaks', () => {
  const { client } = joined(), { input: { camera }, player } = client.state
  player.sunk = 0.5
  client.input.lookAt({ x: 0.5, y: player.position.y - 0.5, z: 9 })
  assert.equal(Math.abs(camera.pitch), 0)
})
