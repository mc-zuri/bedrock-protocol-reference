// What the client sends by itself can be written on every version, and reads back whole.
import { suite, test } from 'node:test'
import { versions } from '../support/versions.ts'
import { Wire } from '../../src/protocol/wire.ts'
import type { PlayerState } from '../../src/state/player.ts'
import { stateOf } from '../support/fake.ts'
import { assertWritable } from '../support/writable.ts'
import { playerAuthInput } from '../../src/protocol/codecs/player_auth_input.ts'
import { SwingSource, swingArm } from '../../src/protocol/codecs/animate.ts'
import { clearAimAssist } from '../../src/protocol/codecs/client_camera_aim_assist.ts'
import { breaksNow, destroysBlock, digActions } from '../../src/protocol/codecs/digging.ts'
import { breakBlock } from '../../src/protocol/codecs/inventory_transaction.ts'
import { movePlayer } from '../../src/protocol/codecs/move_player.ts'
import { dimensionChangeAck, startItemUseOn, stopItemUseOn } from '../../src/protocol/codecs/player_action.ts'
import { loadingScreen, loadingScreens } from '../../src/protocol/codecs/serverbound_loading_screen.ts'
import { BlockFace, LoadingScreenType } from '../../src/protocol/enums.ts'
import { versionInfo } from '../../src/protocol/version-info.ts'

for (const version of versions) {
  suite(version, () => {
    const wire = new Wire(version), info = versionInfo(version), position = { x: 1, y: 100, z: 2 }
    const input = (name: string, known: Partial<PlayerState>, serverBreaks = false): void => {
      void test(name, () => {
        const state = stateOf({ player: { entityId: 5n, position: { x: 0.5, y: 101.62, z: 0.5 }, tick: 7n, ...known } }, version)
        state.globals.serverBreaks = serverBreaks
        assertWritable(wire, { name: 'player_auth_input', params: playerAuthInput(state) })
        if (state.globals.version.digsInInput) return
        for (const params of digActions(state)) assertWritable(wire, { name: 'player_action', params })
        if (breaksNow(state)) assertWritable(wire, { name: 'inventory_transaction', params: breakBlock(state, { position, face: BlockFace.Up }) })
      })
    }
    input('player_auth_input', {})
    input('player_auth_input after a teleport', { teleported: true })
    for (const stage of ['start', 'next', 'go on', 'end', 'at once', 'let go'] as const) {
      for (const serverBreaks of info.digsInInput ? [false, true] : [false]) input(`digging: ${stage}, the ${serverBreaks ? 'server' : 'client'} breaks`, { digging: { position, face: BlockFace.Up, stage } }, serverBreaks)
    }
    for (const params of loadingScreens({ version: info })) test(`serverbound_loading_screen ${params.type}`, () => assertWritable(wire, { name: 'serverbound_loading_screen', params }))
    if (info.loadingScreen) test('serverbound_loading_screen of a dimension', () => assertWritable(wire, { name: 'serverbound_loading_screen', params: loadingScreen(LoadingScreenType.Start, 3) }))
    test('player_action dimension_change_ack', () => assertWritable(wire, { name: 'player_action', params: dimensionChangeAck(stateOf({ player: { entityId: 5n } }, version)) }))
    test('player_action creative_player_destroy_block', () => assertWritable(wire, { name: 'player_action', params: destroysBlock(stateOf({ player: { entityId: 5n, gameMode: 'creative', digging: { position, face: BlockFace.Up, stage: 'at once' } } }, version))! }))
    const aim = clearAimAssist({ version: info })
    if (aim) test('client_camera_aim_assist', () => assertWritable(wire, { name: 'client_camera_aim_assist', params: aim }))
    test('animate swing_arm', () => assertWritable(wire, { name: 'animate', params: swingArm(5n, SwingSource.Build) }))
    test('move_player', () => assertWritable(wire, { name: 'move_player', params: movePlayer(stateOf({ player: { entityId: 5n, position: { x: 0.5, y: 101.62, z: 0.5 }, tick: 7n } }, version)) }))
    const useState = stateOf({ player: { entityId: 5n } }, version)
    const startUse = startItemUseOn(useState, { position, result: { ...position, y: position.y + 1 }, face: BlockFace.Up })
    const stopUse = stopItemUseOn(useState, { position: { ...position, y: position.y + 1 } })
    if (startUse) test('player_action start_item_use_on', () => assertWritable(wire, { name: 'player_action', params: startUse }))
    if (stopUse) test('player_action stop_item_use_on', () => assertWritable(wire, { name: 'player_action', params: stopUse }))
  })
}
