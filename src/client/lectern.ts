// The book on a lectern.
import { ActionError } from '../errors.ts'
import type { Client } from './client.ts'
import type { Digger } from './digging.ts'
import type { Gear } from './gear.ts'
import type { Wait } from './waiter.ts'
import { BlockFace } from '../protocol/enums.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { Match } from '../state/inventory.ts'
import { lecternAt } from '../state/lectern.ts'
import { blockKey } from '../state/world.ts'

export const BOOK = /^(writable|written)_book$/

export async function putBook (client: Client, gear: Gear, at: Vec3, match: Match, wait: Wait): Promise<void> {
  const { state: { world } } = client
  if (lecternAt(world, at)) throw new ActionError('not_possible', `There is a book on the lectern at ${blockKey(at)}`)
  await gear.wear(match, 'mainhand', wait)
  client.internals.interaction.clickBlock(at)
  await client.until(() => lecternAt(world, at), `the book on the lectern at ${blockKey(at)}`, wait)
}

/** A hit is enough: the lectern stays. */
export async function takeBook (client: Client, digger: Digger, at: Vec3, wait: Wait): Promise<void> {
  const { state: { world } } = client
  if (!lecternAt(world, at)) throw new ActionError('not_possible', `There is no book on a lectern at ${blockKey(at)}`)
  await digger.hit(at, BlockFace.Up, () => !lecternAt(world, at), 'the book to fall off the lectern', wait)
}
