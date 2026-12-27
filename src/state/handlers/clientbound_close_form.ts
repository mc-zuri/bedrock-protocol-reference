import type { Handler } from './handler.ts'

/** Server forces any open UI form to close (1.21.20+). */
export const clientboundCloseForm: Handler<'clientbound_close_form'> = ({ forms }) => {
  if (forms.current) forms.owed.push({ id: forms.current.id, reason: 'closed' })
  forms.current = undefined
}
