// Fishing: the rod is used once to cast the hook, and once more when a fish pulls at it.
import { ActionError } from '../errors.ts'
import type { Client } from './client.ts'
import type { Wait } from './waiter.ts'
import type { Item } from '../protocol/items.ts'
import type { ClientState, Entity } from '../state/state.ts'
import { inHand } from '../state/using.ts'

/** The longest that a fish lets one wait, without Lure and with some to spare. */
const PATIENCE = 1200
/** How far from the hook what it has caught comes out of the water. */
const NEAR = 3
/** The ticks after the hook in which that still comes. */
const LATE = 10

/** The hook that the player has cast. */
export const hookOf = ({ entities, player }: ClientState): [bigint, Entity] | undefined =>
  [...entities].find(([, { type, metadata }]) => type === 'fishing_hook' && metadata.get('owner_eid') === player.uniqueId)

/** Casts the rod in the hand, waits for a fish and pulls it out: gives what was caught, or undefined when it got away. */
export async function fish (client: Client, wait: Wait): Promise<Item | undefined> {
  const { state, state: { entities }, internals: { interaction } } = client
  if (inHand(state)?.name !== 'fishing_rod') throw new ActionError('not_possible', 'There is no fishing rod in the hand')
  const cast = () => hookOf(state)
  if (cast()) throw new ActionError('not_possible', 'The player fishes already')
  const use = async () => {
    interaction.useItem()
    // the key goes up again, if the server has not ended the use before
    await client.wait(1, wait)
    await client.wait(1, wait)
    if (state.player.using) interaction.releaseItem()
  }
  await use()
  const [id, hook] = await client.until(cast, 'the fishing hook', wait)
  const isOut = () => entities.get(id) === hook
  await client.until(() => {
    if (!isOut()) throw new ActionError('not_possible', 'The fishing hook is gone')
    return hook.bites
  }, 'a fish', { ...wait, ticks: wait.ticks ?? PATIENCE })
  const before = new Set(entities.keys())
  const caught = () => [...entities].find(([other, { fished, start = hook.position }]) =>
    !before.has(other) && fished && Math.hypot(start.x - hook.position.x, start.y - hook.position.y, start.z - hook.position.z) <= NEAR)?.[1]
  await use()
  await client.until(() => caught() ?? !isOut(), 'the fishing hook to come back', wait)
  for (let i = 0; i < LATE && !caught(); i++) await client.wait(1, wait)
  return caught()?.item
}
