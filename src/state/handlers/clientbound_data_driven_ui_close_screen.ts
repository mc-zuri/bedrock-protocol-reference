import type { Handler } from './handler.ts'

/** The server closes the screen of a script, or any without an id: the client says that it is gone. */
export const closeScriptScreen: Handler<'clientbound_data_driven_ui_close_screen'> = ({ forms }, { form_id: id }) => {
  const { script } = forms
  if (!script || (id !== undefined && id !== script.id)) return
  forms.gone.push(script)
  forms.script = undefined
}
