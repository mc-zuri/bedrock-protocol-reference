import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lentTo } from '../actions/slots.ts'
import { AREA_OF, SCREEN_AREA } from './containers.ts'
import { enumOf, schemaOf } from './schema.ts'
import { VERSIONS } from './versions.ts'

test('every container and every screen of every version has its place', () => {
  for (const version of VERSIONS) {
    const { WindowType: screens, ContainerSlotType: containers } = schemaOf(version).types
    for (const name of Object.values(enumOf(screens))) assert.ok(name in SCREEN_AREA, `${version} ${name}`)
    if (containers) for (const name of Object.values(enumOf(containers))) assert.ok(name in AREA_OF, `${version} ${name}`)
  }
})

test('what is put back when a screen closes is the player\'s', () => {
  for (const window of ['anvil', 'trading', 'workbench'] as const) assert.deepEqual(new Set(lentTo(window).map(({ container }) => AREA_OF[container])), new Set(['ui']))
})
