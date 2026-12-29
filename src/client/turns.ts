// What takes more than one request goes one after the other: two of them at once would close each other's screens, or take each other's slots.

export class Turns {
  private last: Promise<unknown> | undefined

  /** Does it at once, or when what was asked for before has ended, however that went. */
  take<T> (act: () => Promise<T>): Promise<T> {
    const result = this.last ? this.last.then(act) : act(), ended = result.catch(() => {}).finally(() => { if (this.last === ended) this.last = undefined })
    this.last = ended
    return result
  }
}
