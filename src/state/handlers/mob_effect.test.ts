import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('tracks added and removed mob effects on the local player', () => {
  const added = after('mob_effect', { runtime_entity_id: 5n, event_id: 'add', effect_id: 1, amplifier: 1, duration: 200 }, { player: { entityId: 5n } })
  assert.deepEqual(added.player.effects.get(1), { amplifier: 1, duration: 200 })
  const removed = after('mob_effect', { runtime_entity_id: 5n, event_id: 'remove', effect_id: 1, amplifier: 0, duration: 0 }, { player: added.player })
  assert.equal(removed.player.effects.size, 0)
  const numericRemoved = after('mob_effect', { runtime_entity_id: 5n, event_id: 3, effect_id: 1, amplifier: 0, duration: 0 }, { player: { entityId: 5n, effects: new Map([[1, { amplifier: 0, duration: 10 }]]) } })
  assert.equal(numericRemoved.player.effects.size, 0)
  const ignored = after('mob_effect', { runtime_entity_id: 9n, event_id: 'add', effect_id: 1, amplifier: 0, duration: 10 }, { player: { entityId: 5n } })
  assert.equal(ignored.player.effects.size, 0)
})
