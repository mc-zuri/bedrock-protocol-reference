// Comes, goes, and tells how things are.
import { z } from 'zod'
import { defaults } from '../defaults.ts'
import type { Played } from '../played.ts'
import { asks, plain, quick, type Tool } from '../tool.ts'
import { far, itemText, place } from '../words.ts'
import { formText } from './form-text.ts'

/** So far away, in blocks, status looks. */
const AROUND = 24
const DIMENSIONS = ['overworld', 'nether', 'end']

function statusText (played: Played): string {
  const { client, client: { player, world, entities, players, state, inventory }, name } = played, { timeOfDay: time } = world, form = formText(client)
  const kinds = new Map<string, number>()
  for (const { entity: { type } } of entities.near(({ type: one }) => one !== 'player', AROUND)) kinds.set(type, (kinds.get(type) ?? 0) + 1)
  const others = players.all.filter(({ name: other }) => other !== name).map(({ name: other, entityId }) => { const entity = entityId === undefined ? undefined : entities.get(entityId); return `${other}${entity ? ` at ${place(entity.position)}` : ''}` })
  const worn = Object.entries(player.equipment).flatMap(([slot, item]) => item ? [`${slot}: ${itemText(item)}`] : [])
  return [
    `${name} is at ${place(player.position)} in the ${DIMENSIONS[state.world.dimension]}, ${state.player.gameMode}, version ${client.version}`,
    player.seesCredits ? 'The credits after the End are shown: use leave_credits' : player.isDead ? 'It is dead: use respawn' : `Health ${player.health ?? '?'} of 20, food ${player.food ?? '?'} of 20, level ${player.level ?? 0}`,
    `Now: ${played.action ?? (player.isSleeping ? 'sleeps' : 'nothing')}`,
    `Time ${time ?? '?'} of 24000 (${time === undefined ? '?' : time < 12542 || time > 23460 ? 'day' : 'night: beds can be used, and monsters come'})${world.isThundering ? ', thunder' : world.isRaining ? ', rain' : ''}`,
    `Holds and wears: ${worn.join('; ') || 'nothing'}`,
    `Has ${inventory.items().length} stacks: see inventory`,
    `Players: ${others.join('; ') || 'no others'}`,
    `Within ${AROUND} blocks: ${[...kinds].map(([type, count]) => `${count} ${type}`).join(', ') || 'no entities'}`,
    ...played.unread.length ? [`${played.unread.length} lines of chat to read: use read_chat`] : [],
    ...form ? [`A form is open:\n${form}`] : [],
    ...player.position.y < -200 ? ['It falls out of the world'] : []
  ].join('\n')
}

export const status: Tool[] = [
  plain('connect', 'Lets a player join a server, or a Realm of the account. What is not said comes from the command line of this MCP server.', {
    host: z.string().optional(),
    port: z.int().min(1).max(65535).optional().describe('Default: 19132'),
    version: z.string().optional().describe('As 1.21.42; most servers tell it by themselves'),
    username: z.string().optional().describe('With signIn it only names the account'),
    signIn: z.boolean().optional().describe('With a Microsoft account, which most public servers and all Realms want'),
    realm: z.string().optional().describe('The code of an invite, or the name of a Realm that the account has'),
    proxy: z.string().optional().describe('socks5://name:password@host:port'),
    trustKey: z.boolean().optional().describe('The person that you work for has said yes to the key of the server')
  }, async (given, { players, signal }) => {
    const said = Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined)), player = await players.connect({ username: 'Player', ...defaults, ...said }, signal)
    return typeof player === 'string' ? player : statusText(player)
  }),
  quick('disconnect', 'The player leaves the server', {}, async played => {
    await played.leave()
    return `${played.name} has left`
  }),
  asks('status', 'Where the player is, how it is, what it does, and who and what is around', {}, statusText),
  quick('wait', 'Waits until the action has ended; without one until somebody writes, or the time is over', { seconds: z.number().min(0).max(50).optional().describe('Default: 45') }, (played, { seconds = 45 }, { signal }) => played.wait(seconds * 1000, signal)),
  quick('stop', 'Stops what the player does', {}, async played => await played.stop() ? 'It has stopped' : 'It does nothing'),
  asks('entities', 'The entities and players around, the nearest first, with the ids for follow, attack and click_entity', {
    type: z.string().optional().describe('Only these, as cow or item'), distance: z.number().max(128).optional().describe('Default: 24')
  }, ({ client }, { type, distance = AROUND }) => client.entities.near(type?.replace('minecraft:', ''), distance).slice(0, 50).map(({ id, entity, distance: away }) => {
    const who = client.players.all.find(({ entityId }) => entityId === id)?.name
    return `${id}: ${entity.type}${who ? ` ${who}` : ''}${entity.item ? ` ${itemText(entity.item)}` : ''} at ${place(entity.position)}, ${far(away)}`
  }).join('\n') || 'None')
]
