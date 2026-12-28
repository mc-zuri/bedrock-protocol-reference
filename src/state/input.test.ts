import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ControlKey, clearKeys, createInput, latchInput, setKey, setLook, turnBy } from './input.ts'

test('keys track held state and press/release edges across a tick latch', () => {
  const input = createInput()
  setKey(input, ControlKey.Forward, true)
  setKey(input, ControlKey.Forward, true) // idempotent
  setKey(input, ControlKey.Jump, true)
  setKey(input, ControlKey.Jump, false) // tap within one tick
  input.raw = { ascend: true }

  const first = latchInput(input)
  assert.deepEqual([first.held.forward, first.held.jump, first.pressedEdges, first.releasedEdges, first.raw],
    [true, false, { forward: true, jump: true }, { jump: true }, { ascend: true }])

  // edges reset on next tick while held remains true
  input.raw = undefined
  const second = latchInput(input)
  assert.deepEqual([second.held.forward, second.pressedEdges, second.releasedEdges, second.raw], [true, {}, {}, undefined])

  clearKeys(input)
  const third = latchInput(input)
  assert.deepEqual([third.held.forward, third.releasedEdges], [false, { forward: true }])
})

test('camera look and incremental turnBy accumulate deltas and clamp pitch', () => {
  const input = createInput()
  setLook(input, { pitch: 10, yaw: 45 })
  turnBy(input, 15, 100) // clamps pitch to 90 (+80)
  turnBy(input, -5, -200) // clamps pitch to -90 (-180)
  const latched = latchInput(input)
  assert.deepEqual([latched.camera.pitch, latched.camera.yaw, latched.camera.deltaPitch, latched.camera.deltaYaw], [-90, 55, -90, 55])
  assert.deepEqual([input.camera.deltaPitch, input.camera.deltaYaw], [0, 0])
})

test('getting off is for one tick', () => {
  const input = createInput()
  input.dismount = true
  assert.deepEqual([latchInput(input).dismount, latchInput(input).dismount], [true, undefined])
  input.interactionModel = 'touch'
  assert.deepEqual([latchInput(input).interactionModel, latchInput(input).interactionModel], ['touch', 'touch'], 'it stays')
  input.screen = true
  assert.deepEqual([latchInput(input).screen, latchInput(input).screen], [true, true], 'until it is gone')
})
