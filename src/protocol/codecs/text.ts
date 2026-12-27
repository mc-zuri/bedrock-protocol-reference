import type { Context } from '../items.ts'
import type { PacketsOut } from '../packets.ts'

export interface ChatMessageInput {
  readonly message: string
  readonly sourceName: string
  readonly xuid?: string | undefined
}

/** Formats a serverbound player chat `text` packet for the version's schema. */
export function chatMessage ({ version }: Pick<Context, 'version'>, { message, sourceName, xuid = '' }: ChatMessageInput): PacketsOut['text'] {
  return {
    type: 'chat',
    needs_translation: false,
    ...(version.textCategory && { category: 'authored' as const, chat: 'chat', whisper: 'whisper', announcement: 'announcement' }),
    source_name: sourceName,
    message,
    xuid,
    platform_chat_id: '',
    has_filtered_message: false,
    filtered_message: ''
  }
}
