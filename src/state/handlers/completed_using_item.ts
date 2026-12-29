import type { Handler } from './handler.ts'

/** The server ends the use of the item in the hand: that of a rod, for example, which it says when the hook is out. */
export const completedUsingItem: Handler<'completed_using_item'> = ({ player }) => { player.using = undefined }
