import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseForm } from './forms.ts'

test('parses action, message, and custom modal forms and rejects unknown types', () => {
  const action = parseForm(1, JSON.stringify({ type: 'form', title: 'Menu', content: 'Pick one', buttons: [{ text: 'A' }] }))
  assert.deepEqual(action.payload, { type: 'form', title: 'Menu', content: 'Pick one', elements: [{ type: 'button', text: 'A' }], buttons: [{ text: 'A' }] })

  const actionDefaults = parseForm(2, JSON.stringify({ type: 'form' }))
  assert.deepEqual(actionDefaults.payload, { type: 'form', title: '', content: '', elements: [], buttons: [] })

  const modernAction = parseForm(21, JSON.stringify({
    type: 'form',
    title: 'Modern',
    content: 'Body',
    elements: [
      { type: 'header', text: 'H' },
      { type: 'divider', text: '' },
      { type: 'button', text: 'Plain', image: null },
      { type: 'button', text: 'Icon', image: { type: 'path', data: 'textures/items/apple' } }
    ]
  }))
  assert.deepEqual(modernAction.payload, {
    type: 'form',
    title: 'Modern',
    content: 'Body',
    elements: [{ type: 'header', text: 'H' }, { type: 'divider' }, { type: 'button', text: 'Plain' }, { type: 'button', text: 'Icon', image: { type: 'path', data: 'textures/items/apple' } }],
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

test('every text of a form can be put together from parts', () => {
  const words = { yes: 'Yes', hi: 'Hi %s' }, hi = { rawtext: [{ translate: 'hi', with: ['Bob'] }] }, yes = { rawtext: [{ translate: 'yes' }] }
  const read = (form: object) => parseForm(1, JSON.stringify({ title: hi, ...form }), words).payload
  assert.deepEqual(read({ type: 'form', content: yes, elements: [{ type: 'label', text: hi }, { type: 'button', text: yes }] }),
    { type: 'form', title: 'Hi Bob', content: 'Yes', elements: [{ type: 'label', text: 'Hi Bob' }, { type: 'button', text: 'Yes' }], buttons: [{ text: 'Yes' }] })
  assert.deepEqual(read({ type: 'modal', content: hi, button1: yes, button2: hi }), { type: 'modal', title: 'Hi Bob', content: 'Hi Bob', button1: 'Yes', button2: 'Hi Bob' })
  assert.deepEqual(read({
    type: 'custom_form', submit: yes, icon: { type: 'path', data: 'textures/items/apple' }, content: [
      { type: 'divider', text: '' }, { type: 'input', text: yes, placeholder: hi, default: yes, tooltip: hi }, { type: 'input', text: 'a' },
      { type: 'dropdown', text: yes, options: [yes, hi], default: 1 }, { type: 'step_slider', text: yes, steps: [hi] }]
  }), {
    type: 'custom_form', title: 'Hi Bob', submit: 'Yes', icon: { type: 'path', data: 'textures/items/apple' }, content: [
      { type: 'divider' }, { type: 'input', text: 'Yes', placeholder: 'Hi Bob', default: 'Yes', tooltip: 'Hi Bob' }, { type: 'input', text: 'a' },
      { type: 'dropdown', text: 'Yes', options: ['Yes', 'Hi Bob'], default: 1 }, { type: 'step_slider', text: 'Yes', steps: ['Hi Bob'] }]
  })
})
