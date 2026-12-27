// Plays a recording of the vanilla client into a state, and says which action each of its packets is.
import { ANVIL } from '../../src/actions/slots.ts'
import { isBlockFace, isEnchantOffer, isHotbarSlot, type BeaconPrimaryEffect, type BeaconSecondaryEffect } from '../../src/protocol/enums.ts'
import { offersOf } from '../../src/actions/trading.ts'
import type { Item, ItemLike } from '../../src/protocol/items.ts'
import type { PacketsIn, PacketsSent } from '../../src/protocol/packets.ts'
import { readRequests, readResponses, type Request, type Response, type SlotRef } from '../../src/protocol/requests.ts'
import { Wire, type AnyPacket, type PacketIn } from '../../src/protocol/wire.ts'
import { applyPacket } from '../../src/state/handlers/index.ts'
import { InventoryState, slotKey, type Place } from '../../src/state/inventory.ts'
import { createGlobals, createState, type Globals } from '../../src/state/state.ts'
import { blockKey } from '../../src/state/world.ts'
import { changesOf, type After, type CaseState, type Step } from '../../test/support/inventory-case.ts'
import { recording } from '../../test/support/recording.ts'

/** Something the vanilla client did, and what the server said to it. */
export interface Exchange {
  /** The state before it. */
  state: CaseState
  /** An action of this client for each thing that it did; undefined is one that this client does not have. */
  steps: Array<Step | undefined>
  requests: Request[]
  sent: Buffer
  received: Buffer[]
  /** The server has answered, and `after` is what has changed. */
  answered: boolean
  after: After
}

/** What ends an exchange: the answer to a request, or a packet. 'nothing' is an exchange that another one has mixed with. */
type Awaited = number | 'container_open' | 'container_close' | 'nothing'

/** All that a recording has said of the ids. */
export interface Replay { globals: Globals, wire: Wire, exchanges: Generator<Exchange>, /** By the number of the packet, how many could not be read. */ unread: Map<number, number>, /** Packets that are kept by themselves. */ alone: Alone[] }
export interface Alone { from: 'client' | 'server', packet: AnyPacket, bytes: Buffer }

const HANDLED = new Set(['start_game', 'item_registry', 'crafting_data', 'creative_content', 'set_player_game_type', 'move_player', 'update_block', 'add_entity', 'remove_entity', 'inventory_content',
  'inventory_slot', 'inventory_transaction', 'item_stack_response', 'container_open', 'container_set_data', 'container_close', 'update_trade', 'update_equipment', 'player_enchant_options'])
/** What a case keeps of the server's packets. */
const KEPT = new Set(['inventory_content', 'inventory_slot', 'inventory_transaction', 'item_stack_response', 'container_open', 'container_set_data', 'container_close', 'player_enchant_options'])
/** What a case has by itself: it is no answer to the client, or too long to keep all of it. */
const ALONE = new Set(['crafting_data', 'creative_content', 'update_trade', 'update_equipment', 'player_action'])
const CHANGES_ITEMS = new Set(['inventory_content', 'inventory_slot', 'inventory_transaction', 'container_open', 'container_close'])

const copyOf = (state: CaseState): CaseState => ({
  ...state,
  globals: { ...state.globals },
  player: { ...state.player },
  inventory: new InventoryState(state.inventory.slots),
  screen: { ...state.screen, window: state.screen.window && { ...state.screen.window, data: { ...state.screen.window.data } } },
  requests: { ...state.requests },
  blocks: { ...state.blocks }
})

export function replay (file: string, version: string): Replay {
  const wire = new Wire(version), globals = createGlobals(version)
  const unread = new Map<number, number>(), alone: Alone[] = []
  return { wire, globals, unread, alone, exchanges: exchangesOf(file, wire, globals, unread, alone) }
}

function * exchangesOf (file: string, wire: Wire, globals: Globals, unread: Map<number, number>, alone: Alone[]): Generator<Exchange> {
  const state: CaseState = { ...createState(globals), blocks: {} }
  /** Answers that the client takes in at its next tick: a request of the same tick still names a stack by the request. */
  let held: Response[] = []
  /** What a request has changed: it is put back when the server refuses. */
  const before = new Map<number, Array<[string, Item | undefined]>>()
  const take = (response: Response, inventory: InventoryState) => {
    // (the server of the containers_* recordings accepts without a slot: nothing has moved)
    if (response.status === 0 && response.slots.length) inventory.confirm(response)
    else inventory.apply((before.get(response.id) ?? []).filter(([at]) => (inventory.slots.get(at)?.stackId ?? response.id) === response.id))
  }
  /** What has done nothing is put back from the last one on. */
  const inOrder = (responses: Response[]) => { const done = (r: Response) => r.status === 0 && r.slots.length > 0; return [...responses.filter(done), ...responses.filter(r => !done(r)).reverse()] }
  const settle = (ready: (response: Response) => boolean = () => true) => {
    const [now, later] = [held.filter(ready), held.filter(response => !ready(response))]
    for (const response of inOrder(now)) { take(response, state.inventory); before.delete(response.id) }
    held = later
  }

  /** The state with the answers that the client has not taken in yet. */
  const settled = () => {
    const now = copyOf(state)
    for (const response of inOrder(held)) take(response, now.inventory)
    return now
  }

  /** The last recipe with a known result that was made in the grid. */
  let lastCraft: number | undefined
  let open: Exchange | undefined, waiting = new Set<Awaited>()
  const start = (steps: Array<Step | undefined>, sent: Buffer, wait: Iterable<Awaited>, requests: Request[] = [], from = settled()) => {
    open = { state: from, steps, requests, sent, received: [], answered: false, after: {} }
    waiting = new Set(wait)
  }
  function * end (): Generator<Exchange> {
    if (!open) return
    yield { ...open, answered: waiting.size === 0, after: changesOf(open.state, settled()) }
    open = undefined
  }

  for (const { serverbound, id, bytes } of recording(file)) {
    let packet
    try { packet = wire.read(bytes) } catch { unread.set(id, (unread.get(id) ?? 0) + 1); continue }
    if (ALONE.has(packet.name) && (packet.name !== 'player_action' || /^(interact_block|start_item_use_on)$/.test(String(packet.params.action)))) alone.push({ from: serverbound ? 'client' : 'server', packet, bytes })
    if (!serverbound) {
      if (!HANDLED.has(packet.name)) continue
      if (open && KEPT.has(packet.name)) open.received.push(bytes)
      if (packet.name === 'container_open' || packet.name === 'container_close') waiting.delete(packet.name)
      if (packet.name === 'item_stack_response') {
        const responses = readResponses(packet.params as PacketsIn['item_stack_response'], globals.version)
        for (const { id } of responses) {
          waiting.delete(id)
          if (open && !open.requests.some(r => r.id === id)) waiting.add('nothing')
        }
        held.push(...responses)
        continue
      }
      if (CHANGES_ITEMS.has(packet.name)) settle()
      applyPacket(state, packet as PacketIn)
      if (packet.name === 'update_block') {
        const { position, coordinates = position, block_runtime_id: block } = packet.params as PacketsIn['update_block']
        if (coordinates) state.blocks[blockKey(coordinates)] = block
      }
      if ((packet.name === 'start_game' || packet.name === 'item_registry') && globals.items.has('shield')) wire.setShieldId(globals.items.networkId('shield'))
      continue
    }
    switch (packet.name) {
      case 'player_auth_input': {
        if (waiting.size === 0) yield * end()
        const { position, pitch, yaw } = packet.params
        state.player.position = position
        state.player.rotation = { pitch, yaw }
        break
      }
      case 'interact': if (packet.params.action_id === 'open_inventory') { yield * end(); start([{ action: 'openInventory', args: {} }], bytes, ['container_open']) } break
      case 'container_close': if ('server' in packet.params) { yield * end(); start([{ action: 'closeScreen', args: {} }], bytes, ['container_close']) } break
      case 'mob_equipment': {
        yield * end()
        const { selected_slot: slot, window_id: window, windows_id: before = window } = packet.params as PacketsSent['mob_equipment']
        if (before !== 'inventory' || !isHotbarSlot(slot)) { start([undefined], bytes, []); break } // what the offhand holds
        start([{ action: 'select', args: { slot } }], bytes, [])
        state.player.selected = slot
        break
      }
      case 'inventory_transaction': {
        const data = (packet.params as PacketsSent['inventory_transaction']).transaction.transaction_data
        if (data && 'block_position' in data && data.action_type === 'click_block' && isBlockFace(data.face)) {
          yield * end()
          state.player.position = data.player_pos
          start([{ action: 'clickBlock', args: { position: data.block_position, face: data.face, at: data.click_pos } }], bytes, ['container_open'])
        }
        break
      }
      case 'item_stack_request': {
        yield * end()
        const requests = readRequests(packet.params as PacketsSent['item_stack_request'], globals)
        const named = new Set(requests.flatMap(r => r.actions).flatMap(slotsOf).map(s => s.stackId))
        settle(response => !named.has(response.id))
        state.requests.last = (requests[0]?.id ?? state.requests.last) + 2
        const from = copyOf(state)
        const steps = requests.map(request => {
          const step = stepOf(request, state, lastCraft), slots = new Map(state.inventory.slots)
          if (step?.action === 'craftFromGrid' && step.args.like === undefined) lastCraft = step.args.recipe
          adopt(request, state)
          before.set(request.id, [...new Set([...slots.keys(), ...state.inventory.slots.keys()])].filter(at => slots.get(at) !== state.inventory.slots.get(at)).map(at => [at, slots.get(at)]))
          state.requests.last = request.id
          return step
        })
        start(steps, bytes, [...requests.map(r => r.id), ...(held.length ? ['nothing' as const] : [])], requests, from)
        break
      }
      default: break
    }
  }
  yield * end()
}

const slotsOf = (action: Request['actions'][number]): SlotRef[] => [...('source' in action ? [action.source] : []), ...('destination' in action ? [action.destination] : [])]
const placeOf = ({ container, slot }: SlotRef): Place => ({ container, slot })

/** The action of this client that a request is. */
function stepOf ({ actions, names }: Request, state: CaseState, lastCraft: number | undefined): Step | undefined {
  const [first] = actions
  const output = actions.find(a => (a.type === 'take' || a.type === 'place') && a.source.container === 'creative_output')
  // the client's own choice of the player's slots is left to the action
  const to = output && 'destination' in output && !/^(hotbar_and_inventory|offhand)$/.test(output.destination.container) ? placeOf(output.destination) : undefined
  const times = first && 'times' in first ? first.times : 1
  switch (first?.type) {
    case 'take': case 'place': return actions.length === 1 ? { action: 'move', args: { from: placeOf(first.source), to: placeOf(first.destination), count: first.count } } : undefined
    case 'swap': return { action: 'swap', args: { from: placeOf(first.source), to: placeOf(first.destination) } }
    case 'drop': return { action: 'drop', args: { from: placeOf(first.source), count: first.count, randomly: first.randomly } }
    case 'destroy': return { action: 'destroy', args: { from: placeOf(first.source), count: first.count } }
    case 'beacon_payment': return { action: 'payBeacon', args: { primary: first.primary as BeaconPrimaryEffect, secondary: first.secondary as BeaconSecondaryEffect } }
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
      return state.screen.window?.type === 'cartography'
        ? { action: 'drawMap', args: { to } }
        : { action: 'combineInAnvil', args: { count: material && 'count' in material ? material.count : 0, ...(name !== undefined && { name }), to } }
    }
    case 'craft_recipe': case 'non_implemented': {
      const recipe = first.type === 'craft_recipe' ? first.recipe : undefined
      const results = actions.find(a => a.type === 'results_deprecated')
      const [result] = results && 'items' in results ? results.items : []
      switch (state.screen.window?.type) {
        case 'smithing_table': return { action: 'smithItem', args: { to } }
        case 'grindstone': return { action: 'grind', args: { to } }
        case 'loom': {
          const patterns = result?.nbt?.value['Patterns']
          const last = patterns?.type === 'list' ? (patterns.value.value as Array<Record<string, { value: unknown }>>).at(-1)?.['Pattern']?.value : undefined
          return typeof last === 'string' ? { action: 'applyPattern', args: { pattern: last, to } } : undefined
        }
        case 'stonecutter': {
          const id = recipe ?? state.globals.recipes.find(r => r.station === 'stonecutter' && r.results[0]?.name === result?.name && r.results[0]?.metadata === result?.metadata)?.id
          return id === undefined ? undefined : { action: 'cutStone', args: { recipe: id, times, to } }
        }
        case 'enchantment': {
          const paid = actions.find(a => a.type === 'consume' && a.source.container === 'enchanting_lapis')
          const offer = (paid && 'count' in paid ? paid.count : 1) - 1
          return isEnchantOffer(offer) ? { action: 'enchantItem', args: { offer } } : undefined
        }
        case 'trading': return { action: 'buy', args: { offer: offersOf(state).findIndex(o => o.recipe === recipe), times, to } }
        default: return recipe === undefined ? undefined : { action: 'craftFromGrid', args: { recipe, times, to, ...(lastCraft !== undefined && state.globals.recipes.find(r => r.id === recipe)?.kind === 'multi' && { like: lastCraft }) } }
      }
    }
    default: return undefined
  }
}

/** Takes over what a recorded request does, without the actions that it is compared with. */
function adopt ({ id, actions }: Request, { inventory, globals: { recipes, creative, version } }: CaseState): void {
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
        const item = action.source.container === 'creative_output' ? made && { metadata: 0, ...made, ...(made.blockId && version.resultForm === 'descriptor' && { metadata: 0 }), stackId: 0 } : remove(action.source, action.count)
        if (item) set(action.destination, { ...item, count: (inventory.at(action.destination)?.count ?? 0) + action.count })
        break
      }
      case 'swap': {
        const [a, b] = [inventory.at(action.source), inventory.at(action.destination)]
        set(action.source, b)
        set(action.destination, a)
        break
      }
      case 'drop': case 'destroy': case 'consume': remove(action.source, action.count); break
      default: break
    }
  }
}
