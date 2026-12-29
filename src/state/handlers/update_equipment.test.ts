import assert from 'node:assert/strict'
import { test } from 'node:test'
import { entityOf } from '../../../test/support/fake.ts'
import { after } from '../../../test/support/receive.ts'
import { compounds, int, root } from '../../protocol/nbt.ts'

const inventory = (...slots: number[]) => root({ slots: compounds(slots.map(slotNumber => ({ slotNumber: int(slotNumber) }))) })

test('opens a horse, whose first slots are for what it wears', () => {
  assert.deepEqual(after('update_equipment', { window_id: 6, window_type: 'horse', entity_id: 8n, inventory: inventory(0, 1) }, { entities: new Map([[3n, entityOf('horse', 8n)]]) }).screen.window, { id: 6, type: 'horse', entityId: 3n, data: {}, equips: ['saddle', 'armor'], filled: false })
  assert.deepEqual(after('update_equipment', { window_id: 6, window_type: 'horse', entity_id: 8n, inventory: inventory(1) }).screen.window?.equips, ['armor'], 'a llama')
})
