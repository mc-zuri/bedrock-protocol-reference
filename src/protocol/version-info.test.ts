import assert from 'node:assert/strict'
import { test } from 'node:test'
import { versionInfo } from './version-info.ts'

test('what differs between the versions', () => {
  const of = (version: string) => { const { containerForm, resultForm, ingredientForm, transactionForm, inputForm, loadingScreen, interactBlock } = versionInfo(version); return [containerForm, resultForm, ingredientForm, transactionForm, inputForm, loadingScreen, interactBlock] }
  assert.deepEqual(of('1.16.201'), ['number', 'auxiliary', 'none', 'flat', 'flags', false, true])
  assert.deepEqual(of('1.16.210'), ['name', 'auxiliary', 'none', 'nested', 'flags', false, true])
  assert.deepEqual(of('1.20.10'), ['name', 'legacy', 'network', 'list', 'flags', false, false])
  assert.deepEqual(of('1.21.20'), ['full, id always', 'legacy', 'network', 'list', 'flags', true, false])
  assert.deepEqual(of('1.26.70'), ['full', 'descriptor', 'name', 'list', 'list', true, false])
})

test('what the player sends', () => {
  const of = (version: string) => { const { inputForm, loadingScreen, aimAssist, smallIds, subchunkRequestForm, itemUseActions } = versionInfo(version); return [inputForm, loadingScreen, aimAssist, smallIds, subchunkRequestForm, itemUseActions] }
  assert.deepEqual(['1.16.201', '1.18.0', '1.21.20', '1.21.70', '1.26.40'].map(of), [
    ['flags', false, false, true, 'none', false],
    ['flags', false, false, false, 'single', false],
    ['flags', true, false, false, 'offsets', true],
    ['flags', true, true, false, 'offsets', true],
    ['list', true, true, false, 'coords', true]
  ])
  assert.deepEqual([versionInfo('1.16.201').inputFlags.has('up'), versionInfo('1.20.80').inputFlags.has('block_breaking_delay_enabled'), versionInfo('1.21.0').inputFlags.has('block_breaking_delay_enabled'), versionInfo('1.21.30').inputFlags.has('vertical_collision'), versionInfo('1.26.70').inputFlags.has('vertical_collision')],
    [true, false, true, true, true])
})

test('a version is read once, and the number of an action is there from 1.26.40', () => {
  assert.equal(versionInfo('1.21.42'), versionInfo('1.21.42'))
  assert.deepEqual([versionInfo('1.26.30').legacyActionId('take'), versionInfo('1.26.70').legacyActionId('take'), versionInfo('1.26.70').legacyActionId('craft_recipe')], [undefined, 0, 12])
})
