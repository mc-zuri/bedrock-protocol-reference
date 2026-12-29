// Fishing: the rod is used once to cast the hook, and once more when a fish pulls at it.
import type { Client } from './client.ts'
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
  [...entities].find(([, { type, metadata }]) => type === 'minecraft:fishing_hook' && metadata.get('owner_eid') === player.uniqueId)

/** Casts the rod in the hand, waits for a fish and pulls it out: gives what was caught, or undefined when it got away. */
export async function fish (client: Client, ticks = PATIENCE): Promise<Item | undefined> {
  const { state, state: { entities }, interaction } = client
  if (inHand(state)?.name !== 'fishing_rod') throw new Error('There is no fishing rod in the hand')
  const cast = () => hookOf(state)
  if (cast()) throw new Error('The player fishes already')
  const use = async () => {
    interaction.useItem()
    // the key goes up again, if the server has not ended the use before
    await client.tick()
    await client.tick()
    if (state.player.using) interaction.releaseItem()
  }
  await use()
  const [id, hook] = await client.until(cast, 'the fishing hook')
  const isOut = () => entities.get(id) === hook
  await client.until(() => {
    if (!isOut()) throw new Error('The fishing hook is gone')
    return hook.bites
  }, 'a fish', ticks)
  const before = new Set(entities.keys())
  const caught = () => [...entities].find(([other, { fished, start = hook.position }]) =>
    !before.has(other) && fished && Math.hypot(start.x - hook.position.x, start.y - hook.position.y, start.z - hook.position.z) <= NEAR)?.[1]
  await use()
  await client.until(() => caught() ?? !isOut(), 'the fishing hook to come back')
  for (let i = 0; i < LATE && !caught(); i++) await client.tick()
  return caught()?.item
}
