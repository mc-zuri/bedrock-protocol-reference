import { parseForm } from '../forms.ts'
import type { Handler } from './handler.ts'

/** A page of the server for the settings, which the client has asked for. */
export const serverSettingsResponse: Handler<'server_settings_response'> = ({ forms, globals }, { form_id: id, data }) => {
  forms.settings = parseForm(id, data, globals.registry.language)
}
