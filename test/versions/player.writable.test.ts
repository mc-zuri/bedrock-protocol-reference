// What the client sends by itself can be written on every version, and reads back whole.
import { suite, test } from 'node:test'
import { playerAuthInput } from '../../src/protocol/codecs/player_auth_input.ts'
import { loadingScreens } from '../../src/protocol/codecs/serverbound_loading_screen.ts'
import { versionInfo } from '../../src/protocol/version-info.ts'
import { Wire } from '../../src/protocol/wire.ts'
import { createPlayer } from '../../src/state/player.ts'
import { versions } from '../support/versions.ts'
import { assertWritable } from '../support/writable.ts'

for (const version of versions) {
  suite(version, () => {
    const wire = new Wire(version), globals = { version: versionInfo(version) }
    for (const teleported of [false, true]) {
      test(`player_auth_input${teleported ? ' after a teleport' : ''}`, () => {
        const player = createPlayer({ entityId: 5n, position: { x: 0.5, y: 101.62, z: 0.5 }, tick: 7n, teleported })
        assertWritable(wire, { name: 'player_auth_input', params: playerAuthInput(player, globals) })
      })
    }
    for (const params of loadingScreens(globals)) test(`serverbound_loading_screen ${params.type}`, () => assertWritable(wire, { name: 'serverbound_loading_screen', params }))
  })
}
