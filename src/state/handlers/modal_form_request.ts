import { parseForm } from '../forms.ts'
import type { Handler } from './handler.ts'

/** Parses a serverbound UI form (modal_form_request) and makes it the current open form, unless something else is open. */
export const modalFormRequest: Handler<'modal_form_request'> = ({ forms, screen, globals }, { form_id: id, data }) => {
  if (forms.current || screen.window) { forms.owed.push({ id, reason: 'busy' }); return }
  const form = parseForm(id, data, globals.registry.language)
  forms.current = form
  forms.history.push(form)
}
