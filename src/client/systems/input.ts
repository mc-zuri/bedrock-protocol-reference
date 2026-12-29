import type { Client } from '../client.ts'
import { breaksNow, destroysBlock, digActions, wearsTool } from '../../protocol/codecs/digging.ts'
import { clearAimAssist } from '../../protocol/codecs/client_camera_aim_assist.ts'
import { flies } from '../../protocol/codecs/flying.ts'
import { itemStackRequest } from '../../protocol/codecs/item_stack_request.ts'
import { leaveVehicle } from '../../protocol/codecs/interact.ts'
import { breakBlock } from '../../protocol/codecs/inventory_transaction.ts'
import { moveActions } from '../../protocol/codecs/player_action.ts'
import { movePlayer } from '../../protocol/codecs/move_player.ts'
import { playerAuthInput, type AuthInputPhysics } from '../../protocol/codecs/player_auth_input.ts'
import { unlink } from '../../protocol/codecs/vehicle.ts'
import type { LatchedInput } from '../../state/input.ts'
import type { Digging, ReportedMove } from '../../state/player.ts'
import { remember } from '../../state/player.ts'
import { breaksWith } from '../../state/use-item.ts'

/** What comes after each stage of digging: from 'go on' the one who digs ends it. */
const NEXT: Partial<Record<Digging['stage'], Digging['stage']>> = { start: 'go on', next: 'go on', 'go on': 'go on', end: 'let go', 'at once': 'let go', 'start and end': 'let go' }

function sameMove (a: ReportedMove, b: ReportedMove): boolean {
  return a.position.x === b.position.x && a.position.y === b.position.y && a.position.z === b.position.z &&
    a.pitch === b.pitch && a.yaw === b.yaw && a.onGround === b.onGround
}

/** With the breaking in the input the tool wears before it, which still has the tool as it was. */
export function wearTool ({ state, state: { player: { digging, movementAuthority }, globals: { version } }, internals: { interaction } }: Client): void {
  if (digging && version.digsInInput && movementAuthority !== 'client' && breaksNow(state) && wearsTool(state)) interaction.tell(breaksWith(state), told => { digging.told = told })
}

/** What the player begins and ends in a tick, where the input cannot say it: this comes before the sounds of the tick. */
export function sendMoves (client: Client, flags: readonly string[] = []): void {
  for (const action of moveActions(client.state, flags)) client.send('player_action', action)
  const flight = flies(client.state, flags)
  if (flight) client.send(flight.name, flight.params)
}

/** The player's input of a tick: player_auth_input under server authority, or move_player under client authority. */
export function sendInput (client: Client, input: LatchedInput, physics?: AuthInputPhysics): void {
  const { state } = client, { player, globals } = state, { digging } = player
  const position = physics?.position ?? player.position
  const pitch = physics?.pitch ?? input.camera.pitch
  const yaw = physics?.yaw ?? input.camera.yaw
  const headYaw = input.camera.headYaw ?? physics?.head_yaw ?? yaw
  const destroys = destroysBlock(state)
  if (destroys) client.send('player_action', destroys)
  if (digging && (!globals.version.digsInInput || player.movementAuthority === 'client')) {
    for (const action of digActions(state)) client.send('player_action', action)
    if (breaksNow(state)) client.internals.interaction.tell(wearsTool(state) ? breaksWith(state) : [], told => client.send('inventory_transaction', breakBlock(state, digging, told)))
  }
  const landed = !player.wasOnGround && player.onGround

  if (player.movementAuthority === 'client') {
    const current: ReportedMove = { position, pitch, yaw, onGround: player.onGround }
    if (!player.lastReported || !sameMove(player.lastReported, current)) {
      client.send('move_player', movePlayer(state, { position, pitch, yaw, headYaw, onGround: player.onGround }))
      player.lastReported = current
    }
  } else {
    if (player.left) {
      client.send('interact', leaveVehicle(player.left.entityId, player.left.position))
      const vehicle = globals.version.tellsLinks !== 'none' && state.entities.get(player.left.entityId)
      if (vehicle) client.send('set_entity_link', unlink(vehicle.uniqueId, player.uniqueId))
    }
    // Before 1.20.50 vanilla sends move_player(mode=normal, on_ground=true, tick=0n) right before player_auth_input on landing.
    if (globals.version.legacyMoveReport && landed) {
      client.send('move_player', movePlayer(state, { position, pitch, yaw, headYaw, onGround: true }))
    }
    const wear = wearsTool(state) && globals.serverBreaks ? client.internals.stacks.wear() : undefined
    client.send('player_auth_input', playerAuthInput(state, { input, ...(physics && { physics }), ...(wear && { request: itemStackRequest(wear).requests[0]! }) }))
    // until 1.21.80 who gets off does not clear it
    const aim = clearAimAssist(globals, client.state.input.aimAssist), ridesOn = player.rideChanged && (player.riding !== undefined || globals.version.protocol >= 800)
    if (aim && ((physics?.input_data.includes('handled_teleport') ?? player.teleported) || ridesOn)) client.send('client_camera_aim_assist', aim)
    // a camera that is not at the player's eyes always lets the server help
    for (const taken of aim ? player.cameraTurns.splice(0) : []) client.send('client_camera_aim_assist', clearAimAssist(globals, taken || client.state.input.aimAssist)!)
  }
  const stage = digging && NEXT[digging.stage]
  player.digging = stage && { ...digging, stage }
  player.wasOnGround = player.onGround
  remember(player)
  player.tick++
  player.moves = input.held.forward || input.held.back || input.held.left || input.held.right
  player.teleported = false
  player.rideChanged = false
  player.rocket = false
  player.missed = false
  player.gotUp = false
  player.cameraTurns = []
  player.riptide = 0
  player.left = undefined
}
