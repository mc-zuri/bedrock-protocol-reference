// A server for tests on which a player builds: it takes the clicks and breaks as the real one does.
import { decided, otherHalf, turnsTo } from '../../src/build/rules.ts'
import { Board } from '../../src/build/board.ts'
import type { BuildOptions, BuildResult } from '../../src/build/builder.ts'
import { isWall } from '../../src/build/clicks.ts'
import { turned, type Side } from '../../src/build/directions.ts'
import type { Structure } from '../../src/build/structure.ts'
import { isBuiltOver } from '../../src/client/crosshair.ts'
import { add, directionOf } from '../../src/client/look.ts'
import type { BlockFace } from '../../src/protocol/enums.ts'
import type { Vec3 } from '../../src/protocol/packets.ts'
import type { PlayerSlot } from '../../src/protocol/enums.ts'
import { own, slotKey } from '../../src/state/inventory.ts'
import { blockKey, blockKind, runtimeIdAt, type BlockKind } from '../../src/state/world.ts'
import { ITEM_IDS, itemStates, stack } from './fake.ts'
import { runtimeIdOf } from './scene.ts'
import { walking } from './walking.ts'

/** From this protocol on the server opens the screen of a sign. */
const SIGNS = 582
type Click = { transaction?: { transaction_type: string, transaction_data: { action_type: string, block_position: Vec3, face: BlockFace, click_pos: Vec3 } } }

/** The player stands on a floor, and has `items` (`bed[color=14]`, `planks[wood_type=oak]`), up to 36 stacks. `refuses` are the cells where the server lets nothing be put or broken. */
export function building (items: Record<string, number>, version = '1.21.42', refuses: ReadonlySet<string> = new Set()) {
  const game = walking(version), { connection, clock, client, state, state: { world, world: { registry } } } = game, placed: string[] = [], dug: string[] = []
  /** What is in the chests, by their key. */
  const chests = new Map<string, Record<string, number>>()
  const sent = (name: string, count: number, stackId: number) => ({ ...stack('stick', count, stackId), network_id: ITEM_IDS + names.indexOf(name), block_runtime_id: registry.blocksByName[name]?.defaultState ?? 0 })
  const names = [...new Set(['cobblestone', 'dirt', 'stone', 'oak_planks', 'oak_stairs', 'oak_slab', ...Object.keys(items).map(item => item.replace(/\[.*/, '')), 'iron_pickaxe'])]
  state.globals.items.register(itemStates(names))
  connection.accepts = true
  const stacks = Object.entries(items).flatMap(([name, count]) => Array.from({ length: Math.ceil(count / 64) }, (_, i) => ({ name, count: Math.min(64, count - i * 64) })))
  state.inventory.slots.clear()
  const blockOf = (name: string) => registry.blocksByName[name]?.defaultState
  const idOf = (block: BlockKind) => {
    const found = runtimeIdOf(world, block)
    if (found === undefined) throw new Error(`There is no block ${block.name} ${JSON.stringify(block.states)}`)
    return found
  }
  state.inventory.apply(stacks.map(({ name: item, count }, i) => {
    const [name = item, said] = item.split(/[[\]]/), states = Object.fromEntries((said?.split(',') ?? []).map(one => one.split('=') as [string, string])), usual = blockOf(name)
    const kind = usual === undefined || states['color'] ? undefined : blockKind(world, usual), blockId = kind && idOf({ name, states: { ...kind.states, ...states } })
    return [slotKey(own(i as PlayerSlot)), { name, count, metadata: Number(states['color'] ?? 0), stackId: 100 + i, ...blockId !== undefined && { blockId } }]
  }))
  const kindAt = (at: Vec3) => blockKind(world, runtimeIdAt(world, at)!), key = ({ x, y, z }: Vec3) => `${x} ${y - 100} ${z}`
  const set = (at: Vec3, block: BlockKind) => { connection.receive('update_block', { position: at, block_runtime_id: idOf(block) }) }
  /** What the server makes of an item's block. */
  const blockFor = (item: string): string => ({ repeater: 'unpowered_repeater', comparator: 'unpowered_comparator', redstone: 'redstone_wire', oak_sign: 'standing_sign' })[item] ?? item
  /** It is on the other side next to a door, or where there is more wall. */
  const hinge = (at: Vec3, look: Side): number => {
    const beside = (quarters: number) => add(at, directionOf(turned(look, quarters))), walls = (cell: Vec3) => [cell, add(cell, directionOf(1))].filter(one => isWall(world, runtimeIdAt(world, one)!)).length
    return Number(kindAt(beside(-1)).name.endsWith('door') || walls(beside(1)) > walls(beside(-1)))
  }
  const click = ({ transaction }: Click, item: string | undefined) => {
    const data = transaction?.transaction_data
    if (transaction?.transaction_type !== 'item_use' || data?.action_type !== 'click_block') return
    const { block_position: on, face, click_pos: point } = data, there = kindAt(on), front = add(on, directionOf(face)), { yaw } = state.input.camera
    const turns = ['open_bit', 'repeater_delay', 'output_subtract_bit'].find(name => name in there.states)
    if (turns && !state.player.flags.sneaking && turnsTo({ ...there, states: { ...there.states, [turns]: 1 - Math.min(1, Number(there.states[turns])) } }, there)) {
      set(on, { ...there, states: { ...there.states, [turns]: turns === 'repeater_delay' ? (Number(there.states[turns]) + 1) % 4 : 1 - Number(there.states[turns]) } })
      return
    }
    const inside = chests.get(blockKey(on))
    if (inside && !state.player.flags.sneaking) {
      connection.receive('container_open', { window_id: 3, window_type: 'container', coordinates: on, runtime_entity_id: -1n })
      const filled = Object.entries(inside).map(([name, count], i) => sent(name, count, 500 + i))
      connection.receive('inventory_content', { window_id: 3, input: Array.from({ length: 27 }, (_, i) => filled[i] ?? { network_id: 0 }) })
      return
    }
    if (!item || refuses.has(key(front))) return
    const name = blockFor(item), usual = blockOf(name)
    if (usual === undefined) return
    if (/_slab$/.test(name) && there.name === name && face < 2) {
      placed.push(`${key(on)} ${name}`)
      set(on, { name: registry.blocksByName[`double_${name}`] ? `double_${name}` : name.replace('_slab', '_double_slab'), states: there.states })
      return
    }
    // the client has it there already: the others have to hear it too
    if (!isBuiltOver(world, runtimeIdAt(world, front)!)) { set(front, kindAt(front)); return }
    const side = ([3, 4, 2, 5] as const)[((Math.round(yaw / 90) % 4) + 4) % 4] as Side
    const kind = blockKind(world, usual), look = { face, look: side, towards: (side ^ 1) as BlockFace, high: face > 1 && point.y > 0.5, yaw }
    const block = { name, states: { ...kind.states, ...Object.fromEntries(Object.entries(decided(kind, look)).map(([state, value]) => [state, value ?? kind.states[state]!])) } }
    if ('door_hinge_bit' in block.states) block.states = { ...block.states, door_hinge_bit: hinge(front, side) }
    placed.push(`${key(front)} ${name}`)
    set(front, block)
    if (name.endsWith('_sign') && state.globals.version.protocol >= SIGNS) connection.receive('open_sign', { position: front, is_front: true })
    const other = otherHalf(block)
    if (other) set(add(front, directionOf(other.towards)), { name, states: { ...block.states, ['upper_block_bit' in block.states ? 'upper_block_bit' : 'head_piece_bit']: 1 } })
  }
  const send = connection.queue.bind(connection)
  connection.queue = (name, params) => {
    // before the client has taken it out of the hand
    const item = client.player.equipment.mainhand?.name
    send(name, params)
    if (name === 'interact' && 'action_id' in params && params.action_id === 'open_inventory') queueMicrotask(() => { connection.receive('container_open', { window_id: 5, window_type: 'inventory', coordinates: { x: 0, y: 0, z: 0 }, runtime_entity_id: -1n }) })
    if (name === 'inventory_transaction') queueMicrotask(() => { click(params as Click, item) })
  }
  /** Something lies on the ground, until the player is near. */
  const drop = (id: bigint, name: string, { x, y, z }: Vec3) => { connection.receive('add_item_entity', { entity_id_self: id, runtime_entity_id: id, item: sent(name, 1, 0), position: { x: x + 0.5, y, z: z + 0.5 }, velocity: { x: 0, y: 0, z: 0 }, metadata: [], is_from_fishing: false }) }
  const pickUp = () => {
    for (const { id, entity: { item } } of client.entities.near(({ item }) => item !== undefined, 1.5)) {
      const slot = slotKey(own(35 - Number(id % 8n) as PlayerSlot))
      state.entities.delete(id)
      state.inventory.apply([[slot, { ...item!, stackId: 900 }]])
    }
  }
  const each = () => {
    pickUp()
    state.player.flags.sneaking = state.input.held.sneak === true
    const { digging } = state.player
    if (digging && /end|at once/.test(digging.stage) && !refuses.has(key(digging.position)) && !isBuiltOver(world, runtimeIdAt(world, digging.position)!)) {
      dug.push(key(digging.position))
      const other = otherHalf(kindAt(digging.position))
      connection.receive('update_block', { position: digging.position, block_runtime_id: blockOf('air')! })
      if (other) connection.receive('update_block', { position: add(digging.position, directionOf(other.towards)), block_runtime_id: blockOf('air')! })
    }
  }
  /** Builds it, and gives what came of it. */
  const build = async (structure: Structure, options: BuildOptions, always: (tick: number) => void = () => {}) => {
    let ended = false
    const going = client.player.build(structure, options).finally(() => { ended = true })
    going.catch(() => {})
    for (let tick = 0; tick < 30_000 && !ended; tick++) {
      each()
      always(tick)
      await new Promise(setImmediate)
      await clock.tick()
    }
    return await going
  }
  return { ...game, build, each, set, kindAt, placed, dug, chests, drop }
}

type Player = ReturnType<typeof building>
/** Some players on the same server: what one of them does to a block, all of them hear, `late` ticks later. */
export function crew (all: Array<Record<string, number>>, late = 1): { players: Player[], build: (structure: Structure, options: BuildOptions, always?: (tick: number) => void) => Promise<BuildResult[]> } {
  const players = all.map(items => building(items)), waiting: Array<{ due: number, tell: () => void }> = []
  let tick = 0
  const receives = players.map(({ connection }) => connection.receive.bind(connection))
  for (const [i, { connection }] of players.entries()) {
    const others = receives.filter((_, other) => other !== i), receive = receives[i]!
    connection.receive = (name, params) => {
      receive(name, params)
      if (name === 'update_block') waiting.push({ due: tick + late, tell: () => { for (const tell of others) tell(name, params) } })
    }
  }
  const build = async (structure: Structure, options: BuildOptions, always: (tick: number) => void = () => {}) => {
    const board = new Board(), end = { now: false }, going = Promise.all(players.map(({ client }) => client.player.build(structure, { ...options, board }))).finally(() => { end.now = true })
    going.catch(() => {})
    for (; tick < 30_000 && !end.now; tick++) {
      for (const { tell } of waiting.splice(0, waiting.filter(({ due }) => due <= tick).length)) tell()
      for (const { each } of players) each()
      always(tick)
      await new Promise(setImmediate)
      for (const { clock } of players) await clock.tick()
    }
    return await going
  }
  return { players, build }
}
