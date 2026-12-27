import type { Handler } from './handler.ts'

export const showScriptScreen: Handler<'clientbound_data_driven_ui_show_screen'> = ({ forms }, { screen_id: named, form_id: id, data_instance_id: instance }) => {
  if (id === undefined) return
  const kind = named.replace('minecraft:', '')
  forms.script = { id, kind, data: `${kind}_data_${instance}` }
}
