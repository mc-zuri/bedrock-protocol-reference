import type { Client } from '../client.ts'
import { clearAimAssist } from '../../protocol/codecs/client_camera_aim_assist.ts'
import { dimensionChangeAck } from '../../protocol/codecs/player_action.ts'
import { loadingScreen } from '../../protocol/codecs/serverbound_loading_screen.ts'
import { LoadingScreenType } from '../../protocol/enums.ts'
import { columnKey } from '../../state/world.ts'

/** How long the client loads another dimension. */
export interface Loading {
  /** It has the world around the player. */
  world: (client: Client) => boolean
  /** Its loading screen may end. */
  screen: (client: Client) => boolean
}

export const LOADING: Loading = {
  world: ({ state: { world, player: { position: { x, z }, travel }, globals } }) =>
    // from 1.19.50 the server says it first
    (travel?.arrived === true || globals.registry.version['<']('1.19.50')) && world.columns.has(columnKey(Math.floor(x) >> 4, Math.floor(z) >> 4)),
  screen: () => true
}

/** The way into another dimension: the loading screen starts, the world is there, the screen ends. The player moves again in the tick after it. */
export function travel (client: Client, loading: Loading): void {
  const { state, state: { player } } = client, { travel: way } = player
  if (!way) return
  const { screen, stage } = way, acknowledges = stage === 'loading' && loading.world(client)
  if (stage === 'new') {
    if (screen !== undefined) client.send('serverbound_loading_screen', loadingScreen(LoadingScreenType.Start, screen))
    way.stage = 'loading'
  } else if (acknowledges) {
    client.send('player_action', dimensionChangeAck(state))
    if (screen === undefined) player.travel = undefined
    else way.stage = 'acknowledged'
  } else if (stage === 'acknowledged' && loading.screen(client)) {
    client.send('serverbound_loading_screen', loadingScreen(LoadingScreenType.End, screen!))
    player.travel = undefined
  }
  const aim = way.moved || acknowledges ? clearAimAssist(state.globals) : undefined
  way.moved = false
  if (aim) client.send('client_camera_aim_assist', aim)
}
