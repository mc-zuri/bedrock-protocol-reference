import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after } from '../../../test/support/receive.ts'

test('the offers, under both names', () => {
  const option = { cost: 1, option_id: 5 }
  assert.deepEqual([{ options: [option] }, { enchant_options: [option] }, {}].map(params => after('player_enchant_options', params).screen.enchantOptions), [[option], [option], []])
})
