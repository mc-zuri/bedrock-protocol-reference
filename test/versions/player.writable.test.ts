// What the client sends by itself can be written on every version, and reads back whole.
import { suite, test } from 'node:test'
import { versions } from '../support/versions.ts'
import { Wire } from '../../src/protocol/wire.ts'
import type { PlayerState } from '../../src/state/player.ts'
import { stateOf } from '../support/fake.ts'
import { assertWritable } from '../support/writable.ts'
import { playerAuthInput } from '../../src/protocol/codecs/player_auth_input.ts'
import { breaksNow, digActions } from '../../src/protocol/codecs/digging.ts'
import { breakBlock } from '../../src/protocol/codecs/inventory_transaction.ts'
import { loadingScreens } from '../../src/protocol/codecs/serverbound_loading_screen.ts'
import { versionInfo } from '../../src/protocol/version-info.ts'

for (const version of versions) {
  suite(version, () => {
    const wire = new Wire(version), position = { x: 1, y: 100, z: 2 }
    const input = (name: string, known: Partial<PlayerState>, serverBreaks = false): void => {
      void test(name, () => {
        const state = stateOf({ player: { entityId: 5n, position: { x: 0.5, y: 101.62, z: 0.5 }, tick: 7n, ...known } }, version)
        state.globals.serverBreaks = serverBreaks
        assertWritable(wire, { name: 'player_auth_input', params: playerAuthInput(state) })
        if (state.globals.version.digsInInput) return
        for (const params of digActions(state)) assertWritable(wire, { name: 'player_action', params })
        if (breaksNow(state)) assertWritable(wire, { name: 'inventory_transaction', params: breakBlock(state, { position, face: 1 }) })
      })
    }
    input('player_auth_input', {})
    input('player_auth_input after a teleport', { teleported: true })
    for (const stage of ['start', 'go on', 'end', 'at once', 'let go'] as const) {
      for (const serverBreaks of versionInfo(version).digsInInput ? [false, true] : [false]) input(`digging: ${stage}, the ${serverBreaks ? 'server' : 'client'} breaks`, { digging: { position, face: 1, stage } }, serverBreaks)
    }
    for (const params of loadingScreens({ version: versionInfo(version) })) test(`serverbound_loading_screen ${params.type}`, () => assertWritable(wire, { name: 'serverbound_loading_screen', params }))
  })
}
