import type { Handler } from './handler.ts'

/** Records serverbound/clientbound text messages (chat, system, whisper, translation, tip, raw, json). */
export const text: Handler<'text'> = ({ chat }, packet) => {
  chat.messages.push({
    type: String(packet.type),
    ...(packet.source_name !== undefined && { source: packet.source_name }),
    message: packet.message ?? '',
    ...(packet.parameters && { parameters: packet.parameters }),
    needsTranslation: packet.needs_translation
  })
}
