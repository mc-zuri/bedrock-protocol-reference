import { turnLectern } from '../client/leaving.ts'
import type { Wait } from '../client/waiter.ts'
import { ActionError } from '../errors.ts'
import { lecternAt, type Book } from '../state/lectern.ts'
import { Screen } from './screen.ts'

/** The book on a lectern. All who look at it see the same two pages. */
export class LecternScreen extends Screen {
  private get lectern () {
    const lectern = lecternAt(this.client.state.world, this.window.position)
    if (!lectern) throw new ActionError('not_possible', 'There is no book on the lectern')
    return lectern
  }

  get book (): Book { return this.lectern.book }
  /** The left one of the two pages that are open, from 1. */
  get page (): number { return this.lectern.opening * 2 + 1 }

  /** Turns to the two pages that a page is one of, from 1, and waits until the server has turned the book. */
  turnTo (page: number, limit: Wait = {}): Promise<void> {
    return this.inTurn(limit, async wait => {
      const { client, window } = this, { count, opening: now } = this.lectern, opening = Math.floor((page - 1) / 2)
      if (!Number.isInteger(page) || page < 1 || page > count) throw new ActionError('not_possible', `The book has the pages 1 to ${count}, not ${page}`)
      if (client.state.screen.window !== window) throw new ActionError('not_possible', 'The screen lectern is closed')
      client.state.screen.chosen = opening
      if (opening === now) return
      turnLectern(client, window, opening)
      await client.until(() => this.lectern.opening === opening, `page ${page}`, wait)
    })
  }
}
