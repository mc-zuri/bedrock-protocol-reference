import type { Handler } from './handler.ts'

/** Records toast_request notifications sent by the server or packs. */
export const toastRequest: Handler<'toast_request'> = ({ chat }, { title, message }) => {
  chat.toasts.push({ title, message })
}
