import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('records offered resource and behavior packs from resource_packs_info', () => {
  const state = after('resource_packs_info', {
    must_accept: true,
    has_scripts: true,
    has_addons: true,
    texture_packs: [{ uuid: 'rp-1', version: '1.0.0', sub_pack_name: 'hd' }],
    behaviour_packs: [{ uuid: 'bp-1', version: '2.0.0', sub_pack_name: '' }]
  })
  assert.deepEqual(state.packs, {
    mustAccept: true,
    hasScripts: true,
    hasAddons: true,
    resourcePacks: [{ uuid: 'rp-1', version: '1.0.0', subPackName: 'hd' }],
    behaviorPacks: [{ uuid: 'bp-1', version: '2.0.0' }],
    experiments: []
  })
  const minimal = after('resource_packs_info', { must_accept: false, has_scripts: false, texture_packs: [] })
  assert.deepEqual([minimal.packs.hasAddons, minimal.packs.behaviorPacks], [false, []])
})
