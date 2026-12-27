// Chat messages, titles/subtitles/actionbar, and toast notifications received from the server.

export interface ChatMessage {
  type: string
  source?: string | undefined
  message: string
  parameters?: readonly string[] | undefined
  needsTranslation: boolean
}

export interface TitleState {
  title?: string | undefined
  subtitle?: string | undefined
  actionBar?: string | undefined
  fadeIn: number
  stay: number
  fadeOut: number
}

export interface ToastMessage {
  title: string
  message: string
}

export interface ChatState {
  messages: ChatMessage[]
  title: TitleState
  toasts: ToastMessage[]
}

export const createChat = (): ChatState => ({
  messages: [],
  title: { fadeIn: 0, stay: 0, fadeOut: 0 },
  toasts: []
})
