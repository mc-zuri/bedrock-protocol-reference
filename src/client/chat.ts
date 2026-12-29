// Chat messages, titles, action bar, and toast notifications.
import type { Client } from './client.ts'
import type { Wait } from './waiter.ts'
import { chatMessage } from '../protocol/codecs/text.ts'
import type { ChatMessage, TitleState, ToastMessage } from '../state/chat.ts'

export class Chat {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  get messages (): readonly ChatMessage[] { return this.client.state.chat.messages }
  get title (): Readonly<TitleState> { return this.client.state.chat.title }
  get toasts (): readonly ToastMessage[] { return this.client.state.chat.toasts }

  /** Says something in the chat, by the name that the server has for the player. */
  say (message: string, sourceName?: string, xuid?: string): void {
    const { state: { globals, player, listed } } = this.client, self = listed.get(player.uniqueId)
    this.client.send('text', chatMessage(globals, { message, sourceName: sourceName ?? self?.name ?? '', xuid: xuid ?? self?.xuid ?? '' }))
  }

  /** Says something to one player only, with the command for it; an error when the server has no such player. */
  async whisper (name: string, message: string, wait?: Wait): Promise<void> { await this.client.commands.must(`tell ${JSON.stringify(name)} ${message}`, wait) }

  /** Waits for a new chat message matching `match` (checked from the current message count onward). */
  async waitFor (match: string | RegExp | ((message: ChatMessage) => boolean), wait?: Wait): Promise<ChatMessage> {
    const start = this.messages.length
    const test = typeof match === 'string'
      ? (m: ChatMessage) => m.message.includes(match)
      : match instanceof RegExp
        ? (m: ChatMessage) => match.test(m.message)
        : match
    return await this.client.until(() => this.messages.slice(start).find(test), `chat message matching ${String(match)}`, wait)
  }
}
