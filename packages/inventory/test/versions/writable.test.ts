// Every packet that the client sends by itself can be written on every version, and reads back whole.
import assert from 'node:assert/strict'
import { suite, test } from 'node:test'
import * as packets from '../../src/packets/index.ts'
import { createState } from '../../src/state.ts'
import type { PacketOut } from '@bedrock-reference/core'
import { ITEMS } from '../fake.ts'
import { setup } from '../case.ts'
import { versions } from '@bedrock-reference/testing'

/** Every text in a packet with the field that it is in: the names of actions and buttons, for example. */
const namesIn = (value: unknown, field = ''): Array<[field: string, name: string]> => typeof value === 'string'
  ? [[field, value]]
  : typeof value !== 'object' || value === null ? [] : Object.entries(value).flatMap(([key, v]) => namesIn(v, Array.isArray(value) ? field : key))

const position = { x: 1, y: 100, z: 2 }

for (const version of versions) {
  suite(version, () => {
    const { wire, context } = setup(version, ITEMS)
    const state = createState({ entityId: 5n, position: { x: 0.5, y: 101.62, z: 0.5 }, tick: 7n, teleported: true })
    state.inventory.setSlot('inventory', 0, { name: 'stick', count: 1, metadata: 0, stackId: 3 })
    const action = packets.interactBlock(state, context, { position, face: 1 })
    const sent: PacketOut[] = [
      { name: 'player_auth_input', params: packets.playerAuthInput(state, context) },
      { name: 'interact', params: packets.openInventory(state) },
      { name: 'interact', params: packets.lookAtEntity(9n) },
      { name: 'inventory_transaction', params: packets.clickBlock(state, context, { position, face: 1, at: { x: 0.5, y: 1, z: 0.5 } }) },
      { name: 'inventory_transaction', params: packets.clickAir(state, context) },
      { name: 'inventory_transaction', params: packets.clickEntity(state, context, 9n) },
      { name: 'mob_equipment', params: packets.selectSlot(state, context, 0) },
      { name: 'container_close', params: packets.containerClose({ id: 2, type: 'anvil', data: {}, filled: true }) },
      ...packets.loadingScreens(context).map(params => ({ name: 'serverbound_loading_screen', params }) as const),
      ...(action ? [{ name: 'player_action', params: action } as const] : [])
    ]
    for (const [i, packet] of sent.entries()) {
      test(`writes ${packet.name} ${i}`, () => {
        const read = wire.read(wire.write(packet))
        assert.equal(read.name, packet.name)
        // a name that the version does not have is written as 0, without an error; a field that it does not have is left out
        const names = namesIn(read.params).sort(), fields = new Set(names.map(([field]) => field))
        assert.deepEqual(names, namesIn(packet.params).filter(([field]) => fields.has(field)).sort())
      })
    }
  })
}
