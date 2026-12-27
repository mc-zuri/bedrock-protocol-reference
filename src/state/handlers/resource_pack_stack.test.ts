import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('records active pack stack and experiments from resource_pack_stack', () => {
  const state = after('resource_pack_stack', {
    must_accept: true,
    resource_packs: [{ uuid: 'rp-1', version: '1.0.0', name: 'main' }],
    behavior_packs: [{ uuid: 'bp-1', version: '1.2.0', name: '' }],
    game_version: '1.26.70',
    experiments: [{ name: 'gametest', enabled: true }],
    experiments_previously_used: true
  })
  assert.deepEqual(state.packs.resourcePacks, [{ uuid: 'rp-1', version: '1.0.0', subPackName: 'main' }])
  assert.deepEqual(state.packs.behaviorPacks, [{ uuid: 'bp-1', version: '1.2.0' }])
  assert.deepEqual(state.packs.experiments, [{ name: 'gametest', enabled: true }])

  const noBp = after('resource_pack_stack', { must_accept: false, resource_packs: [], game_version: '1.26.70', experiments: [], experiments_previously_used: false })
  assert.deepEqual(noBp.packs.behaviorPacks, [])
})
