// A player who digs.
import { Client } from '../../src/client/client.ts'
import { ManualClock } from '../../src/client/clock.ts'
import { columnAt, setBlock } from '../../src/state/world.ts'
import { FakeConnection } from './fake-connection.ts'
import { itemStates } from './fake.ts'

export const AT = { x: 1, y: 100, z: 2 }

/** The player stands before a block of stone; an iron shovel digs dirt in 3 ticks. */
export function digging (version: string, start: object = {}) {
  const connection = new FakeConnection(), clock = new ManualClock(), client = new Client(connection, version, { clock }), { state } = client
  connection.receive('start_game', { entity_id: 1n, runtime_entity_id: 1n, player_gamemode: 'survival', itemstates: [], dimension: 'overworld', ...start })
  connection.emit('spawn')
  client.step()
  connection.sent.length = 0
  const id = (name: string) => state.globals.registry.blocksByName[name]?.defaultState ?? 0
  columnAt(state.world, 0, 0)
  setBlock(state.world, AT, id('stone'))
  /** The digging in each packet, without those that say nothing of it. */
  const said = () => connection.sent.flatMap(({ name, params }) => {
    if (name === 'player_action') return [(params as { action: string }).action]
    if (name === 'inventory_transaction') return ['transaction']
    if (name !== 'player_auth_input') return []
    const { block_action: actions, transaction } = params as { block_action?: Array<{ action: string }>, transaction?: object }
    return actions ? [actions.map(a => a.action).join('+') + (transaction ? '+transaction' : '')] : []
  })
  const update = (position: object, name: string) => { connection.receive('update_block', { position, coordinates: position, block_runtime_id: id(name) }) }
  const holds = (name: string) => { state.globals.items.register(itemStates([name])); state.inventory.apply([['inventory 0', { name, count: 1, metadata: 0, stackId: 5 }]]) }
  const dirt = () => { setBlock(state.world, AT, id('dirt')); holds('iron_shovel') }
  return { connection, clock, client, said, update, holds, dirt }
}
