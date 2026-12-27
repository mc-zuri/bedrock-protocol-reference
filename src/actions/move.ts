import type { Build } from './action.ts'
import type { Place } from '../state/inventory.ts'

/** Moves items onto an empty slot or the same items; all of them without a count. */
export const move: Build<{ from: Place, to: Place, count?: number | undefined }> = (draft, { from, to, count }) => { draft.move(from, to, count) }
export const swap: Build<{ from: Place, to: Place }> = (draft, { from, to }) => { draft.swap(from, to) }
export const drop: Build<{ from: Place, count?: number | undefined, randomly?: boolean }> = (draft, { from, count, randomly }) => { draft.drop(from, count, randomly) }
/** Into the player's slots; what they have no room for is dropped. With `once` only as much as goes into one of them. */
export const putBack: Build<{ from: Place, once?: boolean }> = (draft, { from, once }) => { draft.putBack(from, { once }) }
/** In creative mode only. */
export const destroy: Build<{ from: Place, count?: number | undefined }> = (draft, { from, count }) => { draft.destroy(from, count) }
