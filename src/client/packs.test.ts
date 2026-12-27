import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joined } from '../../test/support/fake.ts'

test('packs exposes negotiated resource packs, behavior packs, and experiments', () => {
  const { connection, client } = joined('1.26.70')
  connection.receive('resource_packs_info', { must_accept: true, has_scripts: true, has_addons: true, texture_packs: [{ uuid: 'rp-1', version: '1.0.0', sub_pack_name: '' }] })
  connection.receive('resource_pack_stack', {
    must_accept: true,
    resource_packs: [{ uuid: 'rp-1', version: '1.0.0', name: '' }],
    behavior_packs: [{ uuid: 'bp-1', version: '2.0.0', name: '' }],
    game_version: '1.26.70',
    experiments: [{ name: 'beta_apis', enabled: true }, { name: 'other', enabled: false }],
    experiments_previously_used: true
  })
  assert.deepEqual(
    [client.packs.mustAccept, client.packs.hasScripts, client.packs.hasAddons, client.packs.hasResourcePack('rp-1'), client.packs.hasBehaviorPack('bp-1'), client.packs.hasExperiment('beta_apis'), client.packs.hasExperiment('other')],
    [true, true, true, true, true, true, false]
  )
})
