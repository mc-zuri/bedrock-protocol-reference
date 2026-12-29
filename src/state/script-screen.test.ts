import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyUpdate, viewOf, type ScriptValues } from './script-screen.ts'

const NAME = 'minecraft.custom_form_data_1', SCREEN = { id: 1, kind: 'custom_form', data: 'custom_form_data_1' }
/** With the values of the elements by their paths. */
function shows (elements: Array<Record<string, string | number | boolean>>) {
  const values: ScriptValues = new Map<string, string | number | boolean>([[`${NAME}.title`, 'T'], [`${NAME}.layout.length`, elements.length]])
  elements.forEach((element, i) => { for (const [key, value] of Object.entries(element)) values.set(`${NAME}.layout[${i}].${key}`, value) })
  return viewOf(SCREEN, values, raw => raw)
}

test('a custom form has every kind of element', () => {
  const { elements, buttons, title, body } = shows([
    { header_visible: true, text: 'H' }, { label_visible: true, text: 'L' }, { divider_visible: true }, { spacer_visible: true },
    { textfield_visible: true, label: 'Name', text: 'Steve' }, { toggle_visible: true, label: 'On', toggled: true },
    { slider_visible: true, label: 'Size', value: 5, minValue: 0, maxValue: 10, step: 1 },
    { dropdown_visible: true, label: 'Color', value: 7, 'items.length': 2, 'items[0].label': 'red', 'items[0].value': 3, 'items[1].label': 'blue', 'items[1].value': 7 },
    { dropdown_visible: true, label: 'Json', value: 5, items: '[{"label":"one","value":0.0}]' },
    { button_visible: true, label: 'Go' }, { button_visible: true, label: 'Hidden', visible: false }, { button_visible: true, label: 'Last', visible: true }, { unknown_visible: true }])
  assert.deepEqual([title, body, buttons], ['T', '', ['layout[9]', 'layout[11]']])
  assert.deepEqual(elements, [
    { type: 'header', text: 'H' }, { type: 'label', text: 'L' }, { type: 'divider' }, { type: 'spacer' }, { type: 'input', text: 'Name', value: 'Steve' }, { type: 'toggle', text: 'On', value: true },
    { type: 'slider', text: 'Size', value: 5, min: 0, max: 10, step: 1 }, { type: 'dropdown', text: 'Color', value: 1, options: ['red', 'blue'] }, { type: 'dropdown', text: 'Json', value: 0, options: ['one'] }, { type: 'button', text: 'Go' }, { type: 'button', text: 'Last' }])
})

test('a new whole value takes the place of all that was under its name', () => {
  const values: ScriptValues = new Map([['a.b', 1], ['a[0]', 2], ['a', 3], ['ab', 4]])
  applyUpdate(values, 'a', { new_value: { type: 'map', value: [{ key: '1', value: { type: 'int64', value: 9n } }, { key: 'c', value: { type: 'none' } }] } as never })
  assert.deepEqual([...values], [['ab', 4], ['a[1]', 9]])
  applyUpdate(values, 'a', {})
  applyUpdate(values, 'a', { path: 'x', data: true })
  assert.deepEqual([...values], [['ab', 4], ['a[1]', 9], ['a.x', true]])
})
