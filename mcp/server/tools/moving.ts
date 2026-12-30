// Ways, looks and what lives.
import { z } from 'zod'
import { ActionError, type Client, type Near } from '../../../src/index.ts'
import { action, at, cellOf, quick, type Tool } from '../tool.ts'
import { cell, far, place } from '../words.ts'

/** So far a mob can be hit. */
const REACH = 3

const entity = z.string().describe('Its id, the name of a player, or a type for the nearest one, as cow')

export function find ({ entities, players }: Client, wanted: string): Near {
  const near = entities.near(), id = /^-?\d+$/.test(wanted) ? BigInt(wanted) : players.named(wanted)?.entityId
  const found = near.find(id === undefined ? ({ entity: { type } }) => type === wanted.replace('minecraft:', '') : one => one.id === id)
  if (!found) throw new ActionError('not_possible', `There is no ${wanted} near`)
  return found
}

const how = {
  openDoors: z.boolean().optional().describe('Opens doors on the way. Default: true'),
  dig: z.boolean().optional().describe('Digs through what is in the way'),
  build: z.string().optional().describe('Builds bridges and pillars with this block, as dirt'),
  jumpGaps: z.boolean().optional(),
  boats: z.boolean().optional().describe('Crosses water in a boat that it has'),
  glide: z.boolean().optional().describe('Glides with the elytra that it wears, and uses firework rockets'),
  fly: z.boolean().optional().describe('In creative'),
  avoidMobs: z.boolean().optional()
}

export const moving: Tool[] = [
  action('goto', 'Walks to a block: the player stands in it in the end, or within range of it. Use a range of 3 for a block to dig or to open.', { ...cellOf, range: z.number().min(0).optional().describe('Default: 0'), ...how },
    async ({ client }, { x, y, z: along, range = 0, openDoors = true, build, dig = false, jumpGaps = false, boats = false, glide = false, fly = false, avoidMobs = false }, signal) => {
      await client.player.goto({ x, y, z: along }, { range, openDoors, build, dig, jumpGaps, boats, glide, fly, avoidMobs, signal })
      return 'It is there'
    }),
  action('follow', 'Follows an entity or a player until it is gone, or stop', { entity, range: z.number().min(1).optional().describe('Default: 2') }, async ({ client }, { entity: wanted, range }, signal) => {
    await client.player.follow(find(client, wanted).id, { openDoors: true, signal, ...range !== undefined && { range } })
    return `${wanted} is gone`
  }),
  quick('look_at', 'Turns the head to a point', { x: z.number(), y: z.number(), z: z.number() }, ({ client }, point) => {
    client.player.lookAt(at(point))
    return 'It looks there'
  }),
  action('attack', 'Goes to an entity and hits it with what is in the hand, until it is dead or so many hits are done', { entity, hits: z.int().min(1).max(100).optional().describe('Default: until it is dead') }, async ({ client }, { entity: wanted, hits = 100 }, signal) => {
    const { id, entity: { type } } = find(client, wanted), now = () => client.entities.near().find(one => one.id === id)
    let done = 0
    for (; done < hits; done++) {
      const target = now()
      if (!target) return `The ${type} is gone, after ${done} hits`
      if (target.distance > REACH) await client.player.goto(cell(target.entity.position), { range: 2, openDoors: true, signal })
      const { x, y, z: along } = (now() ?? target).entity.position
      client.player.lookAt({ x, y: y + 0.5, z: along })
      client.player.attack(id)
      // it takes no harm again before
      await client.wait(11, { signal })
    }
    return `It was hit ${done} times`
  }),
  quick('click_entity', 'Clicks an entity with what is in the hand: to feed, shear, mount or talk', { entity }, async ({ client }, { entity: wanted }, { signal }) => {
    const { id, distance, entity: { type, position } } = find(client, wanted)
    if (distance > 5) throw new ActionError('not_possible', `The ${type} at ${place(position)} is ${far(distance)}: go there first`)
    client.player.clickEntity(id)
    await client.wait(10, { signal })
    return `Clicked the ${type}`
  }),
  action('sleep', 'Lies down in a bed within reach, at night', cellOf, async ({ client }, bed, signal) => { await client.player.sleep(at(bed), { signal }); return 'It sleeps' }),
  quick('wake', 'Gets up', {}, ({ client }) => { client.player.wake(); return 'It gets up' }),
  quick('leave_credits', 'Leaves the credits after the End: until then the server does not bring the player home', {}, async ({ client }, _, { signal }) => {
    client.player.leaveCredits()
    await client.until(() => client.state.player.credits === undefined && !client.state.player.travel, 'the way home', { signal })
    return 'It is home'
  }),
  quick('respawn', 'Comes back after death', {}, async ({ client }, _, { signal }) => {
    client.player.respawn()
    await client.until(() => !client.player.isDead, 'the respawn', { signal })
    return `It is back at ${place(client.player.position)}`
  })
]
