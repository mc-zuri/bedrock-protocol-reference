// What differs between protocol versions, read from the version's own schema in minecraft-data.
import minecraftData from 'minecraft-data'

const dataOf = (version: string): any => {
  const data = minecraftData(`bedrock_${version}`)
  if (!data?.protocol) throw new Error(`minecraft-data has no Bedrock ${version}`)
  return data
}

const enumOf = (type: any): Record<string, string> => type[1].mappings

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
  legacyActionId: (action: string) => number | undefined
  /** 1.16.201 numbers the containers of a request instead of naming them. */
  containerNumbers?: { byName: Record<string, number>, byNumber: Record<number, string> }
  /** From 1.21.20 a container is a name and the id of a bundle; 1.21.20 always sends that id. */
  containerForm: 'number' | 'name' | 'full' | 'full, id always'
  /** How a request writes the items it expects: 1.16.201-210, up to 1.26.30, from 1.26.40. */
  resultForm: ItemForm
  ingredientForm: 'none' | 'network' | 'name'
  /** 1.26.20 and 1.26.30 say what kind of number a stack id is. */
  stackIdVariant: boolean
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
  interactAction?: string
  items: Record<string, { stackSize: number, maxDurability?: number }>
}

const cache = new Map<string, VersionInfo>()

export function versionInfo (version: string): VersionInfo {
  const known = cache.get(version)
  if (known) return known
  const data = dataOf(version)
  const types = data.protocol.types
  const request = JSON.stringify(types.ItemStackRequest ?? types.ItemStackRequests)
  const actionField = findField(types.ItemStackRequest ?? types.ItemStackRequests, 'type_id')
  const actions = new Set(Object.values(enumOf(actionField)))
  const legacy = LEGACY_ACTIONS.flatMap(name => name === 'non_implemented' ? [...[...actions].filter(a => !LEGACY_ACTIONS.includes(a)), name] : name) // where newer ones went in
  const slot = JSON.stringify(types.StackRequestSlotInfo)
  const full = JSON.stringify(types.FullContainerName ?? null)

  const playerActions = enumOf(findField(types.packet_player_action, 'action') === 'Action' ? types.Action : findField(types.packet_player_action, 'action'))

  const info: VersionInfo = {
    version,
    protocol: data.version.version,
    actions,
    repeats: new Set(Object.entries(actionFields(types.ItemStackRequest ?? types.ItemStackRequests)).filter(([, fields]) => JSON.stringify(fields).includes('times_crafted')).map(([name]) => name)),
    legacyActionId: request.includes('"legacy_type_id"') ? action => legacy.indexOf(action) : () => undefined,
    containerForm: !slot.includes('slot_type') ? 'number' : !slot.includes('FullContainerName') ? 'name' : full.includes('"option"') ? 'full' : 'full, id always',
    resultForm: request.includes('ItemStackRequestInstanceDescriptor') ? 'descriptor' : request.includes('ItemLegacy') ? 'legacy' : JSON.stringify(types.Item).includes('auxiliary_value') ? 'auxiliary' : 'legacy',
    ingredientForm: request.includes('RecipeIngredient2') ? 'name' : request.includes('RecipeIngredient') ? 'network' : 'none',
    stackIdVariant: types.ItemV4NetIdVariant !== undefined,
    transactionForm: !types.TransactionActions ? 'flat' : types.TransactionActions[0] === 'container' ? 'nested' : 'list',
    inputForm: types.InputData ? 'list' : 'flags',
    loadingScreen: types.packet_serverbound_loading_screen !== undefined,
    interactAction: Object.values(playerActions).includes('start_item_use_on') ? undefined : (playerActions as Record<number, string>)[25],
    items: data.itemsByName ?? {}
  }
  if (info.containerForm === 'number') {
    // the next version names the same numbers
    const byNumber = enumOf(dataOf('1.16.210').protocol.types.ContainerSlotType) as Record<number, string>
    info.containerNumbers = { byNumber, byName: Object.fromEntries(Object.entries(byNumber).map(([number, name]) => [name, Number(number)])) }
  }
  cache.set(version, info)
  return info
}

function actionFields (type: any): Record<string, any> {
  if (!type || typeof type !== 'object') return {}
  if (type.compareTo === 'type_id') return type.fields
  return Object.assign({}, ...Object.values(type).map(actionFields))
}

function findField (type: any, name: string): any {
  if (!type || typeof type !== 'object') return undefined
  if (type.name === name) return type.type
  for (const value of Object.values(type)) {
    const found = findField(value, name)
    if (found) return found
  }
}
