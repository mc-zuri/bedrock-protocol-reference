import type { Handler } from './handler.ts'

/** Who leaves the End sees the credits, and is brought home after them. */
export const showCredits: Handler<'show_credits'> = ({ player }, { status }) => { if (status === 0) player.credits = 'shown' }
