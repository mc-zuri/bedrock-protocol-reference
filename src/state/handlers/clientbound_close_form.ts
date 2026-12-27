import type { Handler } from './handler.ts'

/** Server forces any open UI form to close (1.21.20+). */
export const clientboundCloseForm: Handler<'clientbound_close_form'> = ({ forms }) => {
  forms.current = undefined
}
