import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compounds, int, root } from '../../protocol/nbt.ts'
import { after } from '../../../test/support/receive.ts'

test('opens a villager with its offers', () => {
  const trade = (offers: object) => after('update_trade', { window_id: 6, window_type: 'trading', villager_unique_id: 8n, offers }).screen
  const { window, offers } = trade(root({ Recipes: compounds([{ netId: int(77) }]) }))
  assert.deepEqual([window, offers], [{ id: 6, type: 'trading', entityId: 8n, data: {}, filled: false }, [{ netId: int(77) }]])
  assert.deepEqual(trade(root({})).offers, [])
})
