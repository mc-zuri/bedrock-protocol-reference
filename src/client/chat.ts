// Chat messages, titles, action bar, and toast notifications.
import type { Client } from './client.ts'
import { chatMessage } from '../protocol/codecs/text.ts'
import type { ChatMessage, TitleState, ToastMessage } from '../state/chat.ts'

export class Chat {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  get messages (): readonly ChatMessage[] { return this.client.state.chat.messages }
  get title (): Readonly<TitleState> { return this.client.state.chat.title }
  get toasts (): readonly ToastMessage[] { return this.client.state.chat.toasts }

  /** Sends a player chat message. */
  say (message: string, sourceName = '', xuid = ''): void {
    this.client.send('text', chatMessage(this.client.state.globals, { message, sourceName, xuid }))
  }

  /** Waits for a new chat message matching `match` (checked from the current message count onward). */
  async waitFor (match: string | RegExp | ((message: ChatMessage) => boolean), ticks = this.client.limits.answer): Promise<ChatMessage> {
    const start = this.messages.length
    const test = typeof match === 'string'
      ? (m: ChatMessage) => m.message.includes(match)
      : match instanceof RegExp
        ? (m: ChatMessage) => match.test(m.message)
        : match
    return await this.client.until(() => this.messages.slice(start).find(test), `chat message matching ${String(match)}`, ticks)
  }
}
