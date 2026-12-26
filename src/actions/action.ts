import type { Draft } from '../state/draft.ts'
import type { Place } from '../state/inventory.ts'

/** Fills one request from the state in the draft. It sends nothing and waits for nothing. */
export type Build<Args> = (draft: Draft, args: Args) => void

/** Where the result goes: into empty slots of the player when it is not given. */
export interface To { to?: Place | undefined }
