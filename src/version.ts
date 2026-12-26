// What differs between protocol versions, read from the version's own schema in minecraft-data.
import minecraftData, { type Json } from 'minecraft-data'
import { Blocks } from './blocks.ts'
import type { Action } from './requests.ts'
import type { ContainerName } from './protocol/index.ts'

const dataOf = (version: string) => {
  const data = minecraftData(`bedrock_${version}`)
  if (!data?.protocol) throw new Error(`minecraft-data has no Bedrock ${version}`)
  return { protocol: data.version.version, types: data.protocol.types, items: data.itemsByName ?? {}, blocks: new Blocks(data.blockStates ?? []) }
}

const isObject = (json: Json | undefined): json is Record<string, Json> => typeof json === 'object' && json !== null && !Array.isArray(json)
/** The names of a mapper by their number. */
function enumOf (type: Json | undefined): Record<string, string> {
  const mappings = Array.isArray(type) && isObject(type[1]) ? type[1]['mappings'] : undefined
  if (!isObject(mappings)) throw new Error(`Not a mapper: ${JSON.stringify(type)}`)
  return Object.fromEntries(Object.entries(mappings).map(([number, name]) => [number, String(name)]))
}

/** The action types of 1.18.11 to 1.26.30: from 1.26.40 an action also has its number in this list. */
const LEGACY_ACTIONS = ['take', 'place', 'swap', 'drop', 'destroy', 'consume', 'create', 'place_in_container', 'take_out_container', 'lab_table_combine',
  'beacon_payment', 'mine_block', 'craft_recipe', 'craft_recipe_auto', 'craft_creative', 'optional', 'craft_grindstone_request', 'craft_loom_request',
  'non_implemented', 'results_deprecated']

export type ItemForm = 'auxiliary' | 'legacy' | 'descriptor'

export interface VersionInfo {
  version: string
  protocol: number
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
  heldNumber: { click: boolean, select: boolean }
  /** 1.16.201 has its own form of an inventory transaction and of entity ids; 1.16.210 one of the actions in it. */
  transactionForm: 'flat' | 'nested' | 'list'
  /** The buttons of player_auth_input: a flag each, or from 1.26.40 a list of those pressed. */
  inputForm: 'flags' | 'list'
  /** From 1.21.20 the server refuses requests until the client says that its loading screen is gone. */
  loadingScreen: boolean
  /**
   * The player_action that goes with a click on a block before 1.19: without it the server opens nothing but chests,
   * shulker boxes and crafting tables. By number, as minecraft-data has it as `ineract_block` in 1.16.201.
   */
  interactAction?: number
  items: Record<string, { displayName: string, stackSize: number, maxDurability?: number }>
  blocks: Blocks
}

const cache = new Map<string, VersionInfo>()

export function versionInfo (version: string): VersionInfo {
  const known = cache.get(version)
  if (known) return known
  const { protocol, types, items, blocks } = dataOf(version)
  const requestType = types['ItemStackRequest'] ?? types['ItemStackRequests']
  const text = (name: string) => JSON.stringify(types[name] ?? null)
  const request = JSON.stringify(requestType)
  const actions = new Set(Object.values(enumOf(findField(requestType, 'type_id'))))
  const legacy = LEGACY_ACTIONS.flatMap(name => name === 'non_implemented' ? [...[...actions].filter(a => !LEGACY_ACTIONS.includes(a)), name] : name) // where newer ones went in
  const slot = text('StackRequestSlotInfo')
  const playerAction = findField(types['packet_player_action'], 'action')
  const playerActions = Object.values(enumOf(playerAction === 'Action' ? types['Action'] : playerAction))
  const transactions = types['TransactionActions']

  const info: VersionInfo = {
    version,
    protocol,
    actions,
    repeats: new Set(Object.entries(actionFields(requestType)).filter(([, fields]) => JSON.stringify(fields).includes('times_crafted')).map(([name]) => name)),
    legacyActionId: request.includes('"legacy_type_id"') ? action => legacy.indexOf(action) : () => undefined,
    containerForm: !slot.includes('slot_type') ? 'number' : !slot.includes('FullContainerName') ? 'name' : text('FullContainerName').includes('"option"') ? 'full' : 'full, id always',
    resultForm: request.includes('ItemStackRequestInstanceDescriptor') ? 'descriptor' : request.includes('ItemLegacy') ? 'legacy' : text('Item').includes('auxiliary_value') ? 'auxiliary' : 'legacy',
    ingredientForm: request.includes('RecipeIngredient2') ? 'name' : request.includes('RecipeIngredient') ? 'network' : 'none',
    stackIdVariant: types['ItemV4NetIdVariant'] !== undefined,
    heldNumber: { click: findField(types['TransactionUseItem'], 'held_item') === 'Item', select: findField(types['packet_mob_equipment'], 'item') === 'Item' },
    transactionForm: !Array.isArray(transactions) ? 'flat' : transactions[0] === 'container' ? 'nested' : 'list',
    inputForm: types['InputData'] ? 'list' : 'flags',
    loadingScreen: types['packet_serverbound_loading_screen'] !== undefined,
    ...(!playerActions.includes('start_item_use_on') && { interactAction: 25 }),
    ...(!slot.includes('slot_type') && { containerNumbers: containerNumbers() }),
    items,
    blocks
  }
  cache.set(version, info)
  return info
}

/** 1.16.210 names the same numbers. */
function containerNumbers (): NonNullable<VersionInfo['containerNumbers']> {
  const names = Object.entries(enumOf(dataOf('1.16.210').types['ContainerSlotType'])) as Array<[string, ContainerName]>
  return { byNumber: Object.fromEntries(names), byName: Object.fromEntries(names.map(([number, name]) => [name, Number(number)])) }
}

/** The fields of each action type. */
function actionFields (type: Json | undefined): Record<string, Json> {
  if (typeof type !== 'object' || type === null) return {}
  if (isObject(type) && type['compareTo'] === 'type_id' && isObject(type['fields'])) return type['fields']
  return Object.assign({}, ...Object.values(type).map(value => actionFields(value)))
}

function findField (type: Json | undefined, name: string): Json | undefined {
  if (typeof type !== 'object' || type === null) return undefined
  if (isObject(type) && type['name'] === name) return type['type']
  for (const value of Object.values(type)) {
    const found = findField(value, name)
    if (found) return found
  }
  return undefined
}
