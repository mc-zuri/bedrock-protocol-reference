// Plays a recording of the vanilla client into a state, and says which action each of its packets is.
import { offersOf } from '../src/actions/index.ts'
import { ANVIL } from '../src/actions/slots.ts'
import { handlePacket } from '../src/handlers/index.ts'
import { slotKey, type Place } from '../src/inventory.ts'
import { ItemCodec, type Item, type ItemLike } from '../src/items.ts'
import type { PacketsIn, PacketsSent } from '../src/protocol/index.ts'
import { readRequests, readResponses, writeRequests, type Request, type Response, type SlotRef } from '../src/requests.ts'
import { createState, type Context, type State } from '../src/state.ts'
import { versionInfo } from '../src/version.ts'
import { Wire, type PacketIn } from '../src/wire.ts'
import type { Step } from '../test/scenario.ts'
import { recording } from './recording.ts'

/** Something the vanilla client did: the step that should make the same packet from the state before it. */
export interface Moment { step: Step | undefined, name: string, bytes: Buffer, state: State, context: Context, wire: Wire, request?: Request }

const HANDLED = new Set(['start_game', 'item_registry', 'crafting_data', 'creative_content', 'set_player_game_type', 'move_player', 'update_block', 'add_entity', 'remove_entity', 'inventory_content',
  'inventory_slot', 'inventory_transaction', 'item_stack_response', 'container_open', 'container_set_data', 'container_close', 'update_trade', 'update_equipment', 'player_enchant_options'])

const CHANGES_ITEMS = new Set(['inventory_content', 'inventory_slot', 'inventory_transaction', 'container_open', 'container_close'])

export function * replay (file: string, version: string): Generator<Moment> {
  const wire = new Wire(version)
  const info = versionInfo(version)
  const context: Context = { version: info, items: new ItemCodec(info) }
  const state = createState()
  /** Answers that the client takes in at its next tick: a request of the same tick still names a stack by the request. */
  let held: Response[] = []
  /** What a request has changed: it is put back when the server refuses. */
  const before = new Map<number, Array<[string, Item | undefined]>>()
  const take = (response: Response) => {
    // (the server of the containers_* recordings accepts without a slot: nothing has moved)
    if (response.status === 0 && response.slots.length) state.inventory.confirm(response)
    else state.inventory.apply((before.get(response.id) ?? []).filter(([at]) => (state.inventory.slots.get(at)?.stackId ?? response.id) === response.id))
    before.delete(response.id)
  }
  const settle = () => { held.forEach(take); held = [] }

  for (const { serverbound, bytes } of recording(file)) {
    let packet
    try { packet = wire.read(bytes) } catch { continue }
    if (!serverbound) {
      if (!HANDLED.has(packet.name)) continue
      if (packet.name === 'item_stack_response') { held.push(...readResponses(packet.params as PacketsIn['item_stack_response'], info)); continue }
      if (CHANGES_ITEMS.has(packet.name)) settle()
      handlePacket(packet as PacketIn, state, context)
      if ((packet.name === 'start_game' || packet.name === 'item_registry') && context.items.has('shield')) wire.setShieldId(context.items.networkId('shield'))
      continue
    }
    const moment = (step: Step | undefined): Moment => ({ step, name: packet.name, bytes, state, context, wire })
    switch (packet.name) {
      case 'player_auth_input': {
        const { position, pitch, yaw } = packet.params
        state.position = position
        state.rotation = { pitch, yaw }
        break
      }
      case 'interact': if (packet.params.action_id === 'open_inventory') yield moment({ packet: 'openInventory' }); break
      case 'container_close': if ('server' in packet.params) { yield moment({ packet: 'containerClose' }) } break
      case 'mob_equipment': {
        const { selected_slot: slot, window_id: window, windows_id: before = window } = packet.params as PacketsSent['mob_equipment']
        if (before !== 'inventory') { yield moment(undefined); break } // what the offhand holds
        yield moment({ packet: 'selectSlot', slot })
        state.selected = slot
        break
      }
      case 'inventory_transaction': {
        const data = (packet.params as PacketsSent['inventory_transaction']).transaction.transaction_data
        if (data && 'block_position' in data && data.action_type === 'click_block') {
          state.position = data.player_pos
          yield moment({ packet: 'clickBlock', position: data.block_position, face: data.face, at: data.click_pos })
        }
        break
      }
      case 'item_stack_request':
        for (const request of readRequests(packet.params as PacketsSent['item_stack_request'], context)) {
          const named = new Set(request.actions.flatMap(slotsOf).map(s => s.stackId))
          held = held.filter(response => {
            if (named.has(response.id)) return true
            take(response)
            return false
          })
          state.lastRequest = request.id + 2
          yield { ...moment(stepOf(request, state)), bytes: wire.write({ name: 'item_stack_request', params: writeRequests([request], context) }), request }
          const slots = new Map(state.inventory.slots)
          adopt(request, state)
          before.set(request.id, [...new Set([...slots.keys(), ...state.inventory.slots.keys()])].filter(at => slots.get(at) !== state.inventory.slots.get(at)).map(at => [at, slots.get(at)]))
        }
    }
  }
}

const slotsOf = (action: Request['actions'][number]): SlotRef[] => [...('source' in action ? [action.source] : []), ...('destination' in action ? [action.destination] : [])]
const placeOf = ({ container, slot }: SlotRef): Place => ({ container, slot })

/** The action of this client that a request is. */
function stepOf ({ actions, names }: Request, state: State): Step | undefined {
  const [first] = actions
  const output = actions.find(a => (a.type === 'take' || a.type === 'place') && a.source.container === 'creative_output')
  // the client's own choice of the player's slots is left to the action
  const to = output && 'destination' in output && output.destination.container !== 'hotbar_and_inventory' ? placeOf(output.destination) : undefined
  const times = first && 'times' in first ? first.times : 1
  switch (first?.type) {
    case 'take': case 'place': return actions.length === 1 ? { action: 'move', args: { from: placeOf(first.source), to: placeOf(first.destination), count: first.count } } : undefined
    case 'swap': return { action: 'swap', args: { from: placeOf(first.source), to: placeOf(first.destination) } }
    case 'drop': return { action: 'drop', args: { from: placeOf(first.source), count: first.count, randomly: first.randomly } }
    case 'destroy': return { action: 'destroy', args: { from: placeOf(first.source), count: first.count } }
    case 'beacon_payment': return { action: 'payBeacon', args: { primary: first.primary, secondary: first.secondary } }
    case 'craft_creative': return output && 'count' in output ? { action: 'createItem', args: { entry: first.entry, count: output.count, to } } : undefined
    case 'craft_recipe_auto': { // the old versions say the times with the results only
      const told = actions.find(a => a.type === 'results_deprecated')
      return { action: 'craftFromBook', args: { recipe: first.recipe, times: told && 'times' in told ? told.times : times, to } }
    }
    case 'craft_grindstone_request': return { action: 'grind', args: { to } }
    case 'craft_loom_request': return { action: 'applyPattern', args: { pattern: first.pattern, to } }
    case 'optional': {
      const material = actions.find(a => a.type === 'consume' && a.source.slot === ANVIL.material.slot)
      const [name] = names
      return state.window?.type === 'cartography'
        ? { action: 'drawMap', args: { to } }
        : { action: 'combineInAnvil', args: { count: material && 'count' in material ? material.count : 0, ...(name !== undefined && { name }), to } }
    }
    case 'craft_recipe': case 'non_implemented': {
      const recipe = first.type === 'craft_recipe' ? first.recipe : undefined
      const results = actions.find(a => a.type === 'results_deprecated')
      const [result] = results && 'items' in results ? results.items : []
      switch (state.window?.type) {
        case 'smithing_table': return { action: 'smithItem', args: { to } }
        case 'grindstone': return { action: 'grind', args: { to } }
        case 'loom': {
          const patterns = result?.nbt?.value['Patterns']
          const last = patterns?.type === 'list' ? (patterns.value.value as Array<Record<string, { value: unknown }>>).at(-1)?.['Pattern']?.value : undefined
          return typeof last === 'string' ? { action: 'applyPattern', args: { pattern: last, to } } : undefined
        }
        case 'stonecutter': {
          const id = recipe ?? state.recipes.find(r => r.station === 'stonecutter' && r.results[0]?.name === result?.name && r.results[0]?.metadata === result?.metadata)?.id
          return id === undefined ? undefined : { action: 'cutStone', args: { recipe: id, times, to } }
        }
        case 'enchantment': {
          const paid = actions.find(a => a.type === 'consume' && a.source.container === 'enchanting_lapis')
          return { action: 'enchantItem', args: { offer: (paid && 'count' in paid ? paid.count : 1) - 1 } }
        }
        case 'trading': return { action: 'buy', args: { offer: offersOf(state).findIndex(o => o.recipe === recipe), times, to } }
        default: return recipe === undefined ? undefined : { action: 'craftFromGrid', args: { recipe, times, to } }
      }
    }
    default: return undefined
  }
}

/** Takes over what a recorded request does, without the actions that it is compared with. */
function adopt ({ id, actions }: Request, { inventory, recipes, creative }: State): void {
  const set = (place: Place, item: Item | undefined) => inventory.apply([[slotKey(place), item && item.count > 0 ? { ...item, stackId: id } : undefined]])
  const remove = (from: SlotRef, count: number) => {
    const item = inventory.at(from)
    if (item) set(from, { ...item, count: item.count - count })
    return item
  }
  let results: ItemLike[] = [], created = 0
  for (const action of actions) {
    switch (action.type) {
      case 'craft_recipe': case 'craft_recipe_auto': results = recipes.find(r => r.id === action.recipe)?.results ?? []; break
      case 'craft_creative': results = creative.filter(e => e.id === action.entry).map(e => e.item); break
      case 'optional': results = [inventory.at(ANVIL.input) ?? recipes.find(r => r.id === action.recipe)?.results[0]].filter(i => i !== undefined); break
      case 'results_deprecated': results = action.items; break
      case 'create': created = action.result; break
      case 'take': case 'place': {
        const made = results[created]
        const item = action.source.container === 'creative_output' ? made && { metadata: 0, ...made, stackId: 0 } : remove(action.source, action.count)
        if (item) set(action.destination, { ...item, count: (inventory.at(action.destination)?.count ?? 0) + action.count })
        break
      }
      case 'swap': {
        const [a, b] = [inventory.at(action.source), inventory.at(action.destination)]
        set(action.source, b)
        set(action.destination, a)
        break
      }
      case 'drop': case 'destroy': case 'consume': remove(action.source, action.count)
    }
  }
}
