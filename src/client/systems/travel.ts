import type { Client } from '../client.ts'
import { clearAimAssist } from '../../protocol/codecs/client_camera_aim_assist.ts'
import { dimensionChangeAck } from '../../protocol/codecs/player_action.ts'
import { loadingScreen } from '../../protocol/codecs/serverbound_loading_screen.ts'
import { Dimension, LoadingScreenType } from '../../protocol/enums.ts'
import { EYE_HEIGHT } from '../../state/player.ts'
import type { ClientState } from '../../state/state.ts'
import { columnKey, runtimeIdAt } from '../../state/world.ts'

/** How long the client loads another dimension. */
export interface Loading {
  /** It has the world around the player. */
  world: (client: Client) => boolean
  /** Its loading screen may end. */
  screen: (client: Client) => boolean
}

/** From 1.19.50 the server says first that the player is there. Before that the client does so at once, and stands until it has the blocks. */
const serverSays = ({ globals }: ClientState): boolean => !globals.registry.version['<']('1.19.50')

/** From 1.26.60 who comes back to life in another dimension, which has no screen, stands for a tick more. */
const lingers = ({ globals }: ClientState): boolean => globals.registry.version['>=']('1.26.60')

/** Before 1.18.0 the client says nothing until it has the blocks around the player, who moves at once then. */
export const waitsSilently = ({ globals }: ClientState): boolean => globals.registry.version['<']('1.18.0')

/** The ticks from the blocks around the player to its first move. */
const settled = ({ globals }: ClientState): bigint => globals.version.protocol < 527 ? 2n : 1n

/** The client has the blocks where the player stands. */
const hasBlocks = ({ world, player: { position: { x, y, z } } }: ClientState): boolean =>
  runtimeIdAt(world, { x: Math.floor(x), y: Math.floor(y - EYE_HEIGHT), z: Math.floor(z) }) !== undefined

/** The sides of the player's box, and its height. */
const SIDES = [-0.3, 0.3], HEIGHTS = [0, 1.8]

/** From 1.19.0 until 1.19.50 the player moves in the world that it saw when it had its own blocks: what comes since is not there yet. */
function look (state: ClientState): void {
  const { world, player: { position: { x, y, z } } } = state
  if (serverSays(state) || settled(state) !== 1n || !hasBlocks(state)) return
  for (const dx of SIDES) {
    for (const dz of SIDES) {
      for (const dy of HEIGHTS) {
        const at = { x: Math.floor(x + dx), y: Math.floor(y - EYE_HEIGHT + dy), z: Math.floor(z + dz) }, key = columnKey(at.x >> 4, at.z >> 4)
        if (!world.columns.has(key) || runtimeIdAt(world, at) !== undefined) continue
        const unread = world.unread.get(key) ?? new Set()
        world.unread.set(key, unread.add(at.y >> 4))
      }
    }
  }
}

/** Before 1.19.50 the player does not wait for the blocks of the Overworld, nor where it has them when the server has put it there. */
const goesAtOnce = (state: ClientState): boolean =>
  !serverSays(state) && !waitsSilently(state) && (state.world.dimension === Dimension.Overworld || (state.player.travel?.placed === true && hasBlocks(state)))

export const LOADING: Loading = {
  world: ({ state, state: { world, player: { position: { x, z }, travel } } }) =>
    !serverSays(state) || (travel?.arrived === true && world.columns.has(columnKey(Math.floor(x) >> 4, Math.floor(z) >> 4))),
  screen: () => true
}

/** The way into another dimension: the loading screen starts, the world is there, the screen ends. The player moves again in the tick after it. */
export function travel (client: Client, loading: Loading): void {
  const { state, state: { player } } = client, { travel: way } = player
  if (!way) return state.world.unread.clear()
  const { screen, stage } = way, acknowledges = stage === 'loading' && loading.world(client)
  if (stage === 'new') {
    if (screen !== undefined) client.send('serverbound_loading_screen', loadingScreen(LoadingScreenType.Start, screen))
    way.stage = 'loading'
    // without a screen it is there as soon as the world is
    if (screen === undefined) travel(client, loading)
    return
  }
  if (acknowledges) {
    client.send('player_action', dimensionChangeAck(state))
    // (who is dead is there when it stands up)
    if (screen === undefined && (goesAtOnce(state) || (serverSays(state) && !lingers(state))) && !player.dead) player.travel = undefined
    else way.stage = 'acknowledged'
    if (!player.travel) look(state)
    if (waitsSilently(state)) travel(client, loading)
  } else if (stage === 'acknowledged' && screen === undefined && lingers(state)) {
    player.travel = undefined
  } else if (stage === 'acknowledged' && screen === undefined && !(player.dead && serverSays(state))) {
    if (way.loaded === undefined && hasBlocks(state)) {
      way.loaded = player.tick
      look(state)
    }
    if (way.loaded !== undefined && (waitsSilently(state) || player.tick - way.loaded >= settled(state))) player.travel = undefined
  } else if (stage === 'acknowledged' && screen !== undefined && loading.screen(client)) {
    client.send('serverbound_loading_screen', loadingScreen(LoadingScreenType.End, screen))
    player.travel = undefined
  }
  // the dead see nothing
  const aim = player.dead ? undefined : way.moved || acknowledges ? clearAimAssist(state.globals, state.input.aimAssist) : undefined
  way.moved = false
  if (aim) client.send('client_camera_aim_assist', aim)
}
