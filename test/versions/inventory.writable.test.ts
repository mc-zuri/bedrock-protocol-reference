// Every packet that the client sends by itself can be written on every version, and reads back whole.
import { suite, test } from 'node:test'
import type { PacketOut } from '../../src/protocol/wire.ts'
import { ITEMS, stateOf } from '../support/fake.ts'
import { setup } from '../support/inventory-case.ts'
import { versions } from '../support/versions.ts'
import { assertWritable } from '../support/writable.ts'
import * as codecs from '../../src/protocol/codecs/index.ts'

const position = { x: 1, y: 100, z: 2 }

for (const version of versions) {
  suite(version, () => {
    const { wire } = setup(version, ITEMS)
    const state = stateOf({ player: { entityId: 5n, position: { x: 0.5, y: 101.62, z: 0.5 } } }, version)
    state.inventory.setSlot('inventory', 0, { name: 'stick', count: 1, metadata: 0, stackId: 3 })
    const place = { container: 'hotbar', slot: 0 } as const, stick = state.inventory.at(place)!, two = { ...stick, count: 2 }
    const told = { id: -3, changes: [{ place, before: two, after: stick }, { place: { container: 'armor', slot: 3 } as const, before: undefined, after: stick }] }
    const action = codecs.interactBlock(state, { position, face: 1 })
    const sent: PacketOut[] = [
      { name: 'interact', params: codecs.openInventory(state) },
      { name: 'interact', params: codecs.lookAtEntity(9n) },
      { name: 'inventory_transaction', params: codecs.clickBlock(state, { position, face: 1, at: { x: 0.5, y: 1, z: 0.5 }, block: 0 }) },
      { name: 'inventory_transaction', params: codecs.clickAir(state) },
      { name: 'inventory_transaction', params: codecs.releaseItem(state) },
      { name: 'inventory_transaction', params: codecs.clickEntity(state, 9n) },
      { name: 'inventory_transaction', params: codecs.clickAir(state, told) },
      { name: 'inventory_transaction', params: codecs.dropItem(state, stick, { id: 0, changes: [{ place, before: stick, after: undefined }] }) },
      { name: 'mob_equipment', params: codecs.selectSlot(state, 0) },
      { name: 'mob_equipment', params: codecs.holdOffhand(state) },
      { name: 'container_close', params: codecs.containerClose({ id: 2, type: 'container' }) },
      ...(action ? [{ name: 'player_action', params: action } as const] : [])
    ]
    for (const [i, packet] of sent.entries()) {
      test(`writes ${packet.name} ${i}`, () => assertWritable(wire, packet))
    }
  })
}
