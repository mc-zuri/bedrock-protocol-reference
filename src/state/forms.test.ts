import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseForm } from './forms.ts'

test('parses action, message, and custom modal forms and rejects unknown types', () => {
  const action = parseForm(1, JSON.stringify({ type: 'form', title: 'Menu', content: 'Pick one', buttons: [{ text: 'A' }] }))
  assert.deepEqual(action.payload, { type: 'form', title: 'Menu', content: 'Pick one', buttons: [{ text: 'A' }] })

  const actionDefaults = parseForm(2, JSON.stringify({ type: 'form' }))
  assert.deepEqual(actionDefaults.payload, { type: 'form', title: '', content: '', buttons: [] })

  const modernAction = parseForm(21, JSON.stringify({
    type: 'form',
    title: 'Modern',
    content: 'Body',
    elements: [
      { type: 'header', text: 'H' },
      { type: 'button', text: 'Plain', image: null },
      { type: 'button', text: 'Icon', image: { type: 'path', data: 'textures/items/apple' } }
    ]
  }))
  assert.deepEqual(modernAction.payload, {
    type: 'form',
    title: 'Modern',
    content: 'Body',
    buttons: [{ text: 'Plain' }, { text: 'Icon', image: { type: 'path', data: 'textures/items/apple' } }]
  })

  const modal = parseForm(3, JSON.stringify({ type: 'modal', title: 'Confirm', content: 'Sure?', button1: 'Yes', button2: 'No' }))
  assert.deepEqual(modal.payload, { type: 'modal', title: 'Confirm', content: 'Sure?', button1: 'Yes', button2: 'No' })

  const modalDefaults = parseForm(4, JSON.stringify({ type: 'modal' }))
  assert.deepEqual(modalDefaults.payload, { type: 'modal', title: '', content: '', button1: '', button2: '' })

  const custom = parseForm(5, JSON.stringify({ type: 'custom_form', title: 'Settings', content: [{ type: 'toggle', text: 'On' }] }))
  assert.deepEqual(custom.payload, { type: 'custom_form', title: 'Settings', content: [{ type: 'toggle', text: 'On' }] })

  const customDefaults = parseForm(6, JSON.stringify({ type: 'custom_form' }))
  assert.deepEqual(customDefaults.payload, { type: 'custom_form', title: '', content: [] })

  assert.throws(() => parseForm(7, JSON.stringify({ type: 'other' })), /Unknown modal form type: other/)
})
