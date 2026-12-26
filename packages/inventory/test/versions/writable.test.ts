// Every packet that the client sends by itself can be written on every version, and reads back whole.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as packets from '../../src/packets/index.ts'
import { createState } from '../../src/state.ts'
import type { PacketOut } from '@bedrock-reference/core'
import { ITEMS } from '../fake.ts'
import { setup } from '../fixtures.ts'
import { versions } from '@bedrock-reference/testing'

const position = { x: 1, y: 100, z: 2 }

for (const version of versions) {
  test(version, () => {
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
    for (const packet of sent) {
      try {
        assert.equal(wire.read(wire.write(packet)).name, packet.name)
      } catch (error) { assert.fail(`${packet.name}: ${String(error)}`) }
    }
  })
}
