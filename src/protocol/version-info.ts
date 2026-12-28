// What differs between protocol versions, read from the version's own schema in minecraft-data.
import type { ContainerName } from './packets.ts'
import type { Action } from './requests.ts'
import { enumOf, findField, isObject, schemaOf, uses, type Json } from './schema.ts'

/** The action types of 1.18.11 to 1.26.30: from 1.26.40 an action also has its number in this list. */
const LEGACY_ACTIONS = ['take', 'place', 'swap', 'drop', 'destroy', 'consume', 'create', 'place_in_container', 'take_out_container', 'lab_table_combine',
  'beacon_payment', 'mine_block', 'craft_recipe', 'craft_recipe_auto', 'craft_creative', 'optional', 'craft_grindstone_request', 'craft_loom_request',
  'non_implemented', 'results_deprecated']

export type ItemForm = 'auxiliary' | 'legacy' | 'descriptor'

export interface VersionInfo {
  version: string
  protocol: number
  /** The buttons of player_auth_input: a flag each, or from 1.26.40 a list of those pressed. */
  inputForm: 'flags' | 'list'
  /** The input says what the player digs; 1.16.201 has a player_action for it. */
  digsInInput: boolean
  /** From 1.21.20 the server refuses requests until the client says that its loading screen is gone. */
  loadingScreen: boolean
  /** From 1.21.70 the client clears camera aim assist at spawn. */
  aimAssist: boolean
  /** From 1.26.60 the client says when it puts down what is on the cursor. */
  cursorDrag: boolean
  /** From 1.26.60 the client says which recipe of the stonecutter it has chosen. */
  choosesStone: boolean
  /** Before 1.20.50 the client says each craft in a crafting_event. */
  craftingEvent: boolean
  /** The client says what it predicts the player with: 200 ticks after a change, or from 1.26.60 in the tenth of the ticks that are this one modulo 20. */
  predictionSync?: 'after 200' | bigint
  /** From 1.19.1 the client asks the server to let the player fly. */
  asksToFly: boolean
  /** The server tells how long a firework boosts a glide (`movement_effect`). */
  movementEffects: boolean
  /** The sounds of the player that the client says itself: falling until 1.20.0, splashing from 1.17 to 1.20.15, hitting an entity until then, armor that it puts on (seen on 1.19.80 only), and hitting the block that it breaks until 1.20.80. */
  playerSounds: { falls: boolean, splashes: boolean, wears: boolean, hits: boolean, attacks: boolean, named: boolean }
  /** The input flags that player_auth_input supports in this version, in the order of their bits. */
  inputFlags: ReadonlySet<string>
  /** 1.16.201 has a smaller number for an entity's id in some packets, and for the buttons. */
  smallIds: boolean
  /** The action types the version knows. */
  actions: ReadonlySet<string>
  /** The actions that can say how often they are done. */
  repeats: ReadonlySet<string>
  legacyActionId: (action: Action['type']) => number | undefined
  /** 1.16.201 numbers the containers of a request instead of naming them. */
  containerNumbers?: { byName: Partial<Record<ContainerName, number>>, byNumber: Partial<Record<number, ContainerName>> }
  /** From 1.21.20 a container is a name and the id of a bundle; 1.21.20 always sends that id. */
  containerForm: 'number' | 'name' | 'full' | 'full, id always'
  /** How a request writes the items it expects: 1.16.201-210, up to 1.26.30, from 1.26.40. */
  resultForm: ItemForm
  ingredientForm: 'none' | 'network' | 'name'
  /** 1.26.20 and 1.26.30 say what kind of number a stack id is. */
  stackIdVariant: boolean
  /** Whether the item in the hand has has_stack_id as a number; 1.26.20 has it so in a click only. */
  heldNumber: { click: boolean, select: boolean, change: boolean }
  /** The number of the player's own slots in an inventory transaction. */
  inventoryContainer: number
  /** 1.16.201 has its own form of an inventory transaction and of entity ids; 1.16.210 one of the actions in it. */
  transactionForm: 'flat' | 'nested' | 'list'
  /** Whether the server sends sections on demand: none (≤1.17.30), one per packet (1.17.40–1.18.0), offsets (dx/dy/dz), or coords (x/y/z, 1.26.30+). */
  subchunkRequestForm: 'none' | 'single' | 'offsets' | 'coords'
  /**
   * Before 1.19 a player_action goes with a click on a block: without it the server opens nothing but chests, shulker boxes
   * and crafting tables.
   */
  interactBlock: boolean
  /** From 1.19.1 a click on a block is bracketed by start_item_use_on and stop_item_use_on. */
  itemUseActions: boolean
  /** command_request version field: absent (<1.19.60), varint number (1.19.60–1.21.124), or string (1.21.130+). */
  commandVersionForm: 'none' | 'number' | 'string'
  /** modal_form_response layout: plain data string (<1.19.20) or optional response + cancel_reason (1.19.20+). */
  formResponseForm: 'data' | 'optional'
  /** From 1.21.130 text packets carry a category field. */
  textCategory: boolean
  /** Before 1.20.50 the client also sends move_player at spawn and on landing transitions. */
  legacyMoveReport: boolean
  /** The client moves its vehicle before it reads the keys and the packets of the tick: until 1.17.10, and from 1.18.10 to 1.19.0. */
  vehiclesFirst: boolean
  /** 1.20.60 has no field for how the vehicle that the client moves has turned: it is told as the look, and only the head yaw is the player's. */
  looksAsVehicle: boolean
  /** From 1.20.40 the paddles of a boat are told before it is, and it where it has gone in the tick. */
  paddlesFirst: boolean
  /** Until 1.20.60 the client tells how long the paddles have rowed: after that the input says that they do. */
  paddles: boolean
  /** From 1.19.60 to 1.20.15 who gets off tells the server too that it does, and from 1.20.10 says who has got on what after the server. */
  tellsLinks: 'none' | 'off' | 'both'
}

const cache = new Map<string, VersionInfo>()

export function versionInfo (version: string): VersionInfo {
  const known = cache.get(version)
  if (known) return known
  const { protocol, types } = schemaOf(version)
  const requestType = types['ItemStackRequest'] ?? types['ItemStackRequests']
  const actions = new Set(Object.values(enumOf(findField(requestType, 'type_id'))))
  const legacy = LEGACY_ACTIONS.flatMap(name => name === 'non_implemented' ? [...[...actions].filter(a => !LEGACY_ACTIONS.includes(a)), name] : name) // where newer ones went in
  const slot = findField(types['StackRequestSlotInfo'], 'slot_type')
  const [asDescriptor, asLegacy] = ['ItemStackRequestInstanceDescriptor', 'ItemLegacy'].map(name => uses(requestType, name))
  const playerAction = findField(types['packet_player_action'], 'action')
  const playerActions = Object.values(enumOf(playerAction === 'Action' ? types['Action'] : playerAction))
  const transactions = types['TransactionActions']
  const subchunkRequest = types['packet_subchunk_request']
  const commandVersion = findField(types['packet_command_request'], 'version')
  const inputFlag = types['InputFlag']
  const rawFlags = Array.isArray(inputFlag) && isObject(inputFlag[1]) ? inputFlag[1]['flags'] : undefined
  const inputFlags = new Set(
    types['InputData']
      ? Object.values(enumOf(types['InputData']))
      : Array.isArray(rawFlags)
        ? rawFlags.map(f => String(f as string))
        : Object.keys(rawFlags as Record<string, Json>)
  )

  const info: VersionInfo = {
    version,
    protocol,
    inputForm: types['InputData'] ? 'list' : 'flags',
    digsInInput: findField(types['packet_player_auth_input'], 'block_action') !== undefined,
    loadingScreen: types['packet_serverbound_loading_screen'] !== undefined,
    cursorDrag: types['packet_serverbound_cursor_item_drag'] !== undefined,
    choosesStone: types['packet_serverbound_stonecutter_set_recipe'] !== undefined,
    craftingEvent: types['packet_crafting_event'] !== undefined && protocol < 630,
    asksToFly: types['packet_request_ability'] !== undefined,
    movementEffects: Boolean(types['packet_movement_effect']),
    ...(types['packet_client_movement_prediction_sync'] && { predictionSync: protocol >= 2259 ? 3n : protocol >= 2225 ? 0n : 'after 200' }),
    playerSounds: { falls: protocol < 594, splashes: protocol >= 440 && protocol < 618, wears: protocol >= 582 && protocol < 594, hits: protocol < 685, attacks: protocol < 618, named: findField(types['packet_level_sound_event'], 'extra_data') !== undefined },
    aimAssist: types['packet_client_camera_aim_assist'] !== undefined && protocol >= 786,
    inputFlags,
    smallIds: !Array.isArray(transactions),
    actions,
    repeats: new Set(Object.entries(actionFields(requestType)).filter(([, fields]) => findField(fields, 'times_crafted') !== undefined).map(([name]) => name)),
    legacyActionId: findField(requestType, 'legacy_type_id') ? action => legacy.indexOf(action) : () => undefined,
    containerForm: !slot ? 'number' : slot !== 'FullContainerName' ? 'name' : uses(types['FullContainerName'], 'option') ? 'full' : 'full, id always',
    resultForm: asDescriptor ? 'descriptor' : !asLegacy && findField(types['Item'], 'auxiliary_value') ? 'auxiliary' : 'legacy',
    ingredientForm: uses(requestType, 'RecipeIngredient2') ? 'name' : uses(requestType, 'RecipeIngredient') ? 'network' : 'none',
    stackIdVariant: types['ItemV4NetIdVariant'] !== undefined,
    heldNumber: { click: findField(types['TransactionUseItem'], 'held_item') === 'Item', select: findField(types['packet_mob_equipment'], 'item') === 'Item', change: findField(transactions, 'old_item') === 'Item' },
    inventoryContainer: Number(Object.entries(types['ContainerSlotType'] ? enumOf(types['ContainerSlotType']) : {}).find(([, name]) => name === 'inventory')?.[0] ?? 28),
    transactionForm: !Array.isArray(transactions) ? 'flat' : transactions[0] === 'container' ? 'nested' : 'list',
    subchunkRequestForm: !subchunkRequest ? 'none' : !findField(subchunkRequest, 'requests') ? 'single' : findField(subchunkRequest, 'dx') ? 'offsets' : 'coords',
    interactBlock: !playerActions.includes('start_item_use_on'),
    itemUseActions: playerActions.includes('start_item_use_on'),
    commandVersionForm: commandVersion === undefined ? 'none' : commandVersion === 'string' ? 'string' : 'number',
    formResponseForm: findField(types['packet_modal_form_response'], 'has_response_data') !== undefined ? 'optional' : 'data',
    textCategory: findField(types['packet_text'], 'category') !== undefined,
    legacyMoveReport: protocol < 630,
    vehiclesFirst: protocol < 465 || (protocol >= 486 && protocol < 534),
    looksAsVehicle: protocol === 649,
    paddlesFirst: protocol >= 622,
    paddles: protocol < 662,
    tellsLinks: protocol < 567 || protocol >= 618 ? 'none' : protocol < 594 ? 'off' : 'both',
    ...(!slot && { containerNumbers: containerNumbers() })
  }
  cache.set(version, info)
  return info
}

/** 1.16.210 names the same numbers. */
function containerNumbers (): NonNullable<VersionInfo['containerNumbers']> {
  const names = Object.entries(enumOf(schemaOf('1.16.210').types['ContainerSlotType'])) as Array<[string, ContainerName]>
  return { byNumber: Object.fromEntries(names), byName: Object.fromEntries(names.map(([number, name]) => [name, Number(number)])) }
}

/** The fields of each action type. */
function actionFields (type: Json | undefined): Record<string, Json> {
  if (typeof type !== 'object' || type === null) return {}
  if (isObject(type) && type['compareTo'] === 'type_id' && isObject(type['fields'])) return type['fields']
  return Object.assign({}, ...Object.values(type).map(value => actionFields(value)))
}
