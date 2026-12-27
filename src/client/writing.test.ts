import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compound, compoundIn, root, string, stringIn } from '../protocol/nbt.ts'
import { joined } from '../../test/support/fake.ts'

test('a sign that the server has opened closes with a text on the open side, or with what was there', () => {
  const { client, client: { writing, state }, connection } = joined('1.26.70'), position = { x: 1, y: 100, z: 2 }
  const texts = () => connection.sent.splice(0).flatMap(p => p.name === 'block_entity_data' ? [['FrontText', 'BackText'].map(side => stringIn(compoundIn(p.params.nbt.value[side])?.['Text']))] : [])
  const open = (front: boolean) => { connection.receive('open_sign', { position, is_front: front }) }
  assert.throws(() => { writing.sign('x') }, /No sign is open/)
  connection.receive('block_entity_data', { position, nbt: root({ FrontText: compound({ Text: string('old') }), id: string('Sign') }) })
  open(true)
  client.step()
  writing.sign()
  assert.deepEqual([texts(), state.screen.sign], [[['old', undefined]], undefined])
  open(true)
  client.step()
  writing.sign('new')
  assert.deepEqual(texts(), [['new', undefined]])
  open(false)
  client.step()
  writing.sign()
  assert.deepEqual(texts(), [['old', '']])
})
