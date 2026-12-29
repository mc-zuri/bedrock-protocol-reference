// One player, and what it does now: one action at a time, which may go on longer than a client waits for an answer.
import { ActionError, type Client, type Structure, type Vec3 } from '../../src/index.ts'
import { errorText, place } from './words.ts'

/** So long, in ms, a tool waits for an action. Many clients give up after a minute. */
const PATIENCE = 45_000

interface Doing { what: string, progress: string, stop: AbortController, /** What came of it, also when it has failed. */ ended: Promise<Outcome> }
export interface Outcome { text: string, isError: boolean }

export class Played {
  readonly name: string
  readonly client: Client
  /** Buildings by their name, for `build`. */
  readonly designs = new Map<string, Structure>()
  /** The scaffold of a building that was stopped, by where it is. */
  readonly scaffolds = new Map<string, Vec3[]>()
  stopEating: (() => void) | undefined
  private doing: Doing | undefined
  /** An outcome that nobody has heard yet. */
  private untold: Outcome | undefined
  private read = 0
  private readonly patience: number

  constructor (name: string, client: Client, patience = PATIENCE) {
    this.name = name
    this.client = client
    this.patience = patience
  }

  /** What it does now, or nothing. */
  get action (): string | undefined { return this.doing && `${this.doing.what}${this.doing.progress && `, ${this.doing.progress}`}` }

  /** Does something, and waits for it a while: then `wait` waits on. A `signal` that ends stops it. */
  async act (what: string, signal: AbortSignal, does: (signal: AbortSignal, tell: (progress: string) => void) => Promise<string>): Promise<Outcome> {
    if (this.doing) throw new ActionError('not_possible', `${this.name} is busy: ${this.action}. Use wait or stop first`)
    this.untold = undefined
    const stop = new AbortController(), doing: Doing = { what, progress: '', stop, ended: Promise.resolve({ text: '', isError: false }) }
    this.doing = doing
    doing.ended = this.outcome(() => does(stop.signal, progress => { doing.progress = progress })).then(outcome => {
      this.doing = undefined
      this.untold = outcome
      return outcome
    })
    const abort = () => { stop.abort() }
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
    try { return await this.wait(this.patience) } finally { signal.removeEventListener('abort', abort) }
  }

  private async outcome (does: () => Promise<string>): Promise<Outcome> {
    let text = '', isError = false
    try { text = await does() } catch (error) {
      text = errorText(error)
      isError = true
    }
    return { text: `${text}\nThe player is at ${place(this.client.player.position)}.`, isError }
  }

  /** Waits until the action has ended or somebody has written; without either as long as it is told. */
  async wait (ms: number, signal?: AbortSignal): Promise<Outcome> {
    const { doing, client } = this, ends = new AbortController(), from = this.unread.length
    const heard = new Promise<void>(resolve => {
      const timer = setTimeout(resolve, ms), stop = client.events.on('chat', () => { if (!doing && this.unread.length > from) resolve() })
      signal?.addEventListener('abort', () => { resolve() }, { signal: ends.signal })
      ends.signal.addEventListener('abort', () => { clearTimeout(timer); stop() })
    })
    try { await Promise.race([heard, ...doing ? [doing.ended] : []]) } finally { ends.abort() }
    if (this.untold) {
      const outcome = this.untold
      this.untold = undefined
      return outcome
    }
    if (this.doing) return { text: `Not done yet: ${this.action}. Use wait to go on waiting, or stop.`, isError: false }
    return { text: this.unread.length ? 'Somebody has written: use read_chat.' : 'Nothing has happened.', isError: false }
  }

  /** Stops what it does, and waits until it has let go. */
  async stop (): Promise<boolean> {
    const { doing } = this
    doing?.stop.abort()
    await doing?.ended
    this.untold = undefined
    return doing !== undefined
  }

  /** What others have written since `readChat`. */
  get unread (): string[] {
    const { chat: { messages } } = this.client
    return messages.slice(this.read).filter(({ source }) => source !== this.name).map(({ source, message, parameters }) => `${source ? `<${source}> ` : ''}${message}${parameters?.length ? ` [${parameters.join(', ')}]` : ''}`)
  }
  readChat (): string[] {
    const lines = this.unread
    this.read = this.client.chat.messages.length
    return lines
  }

  async leave (): Promise<void> {
    this.stopEating?.()
    await this.stop()
    this.client.disconnect()
  }
}
