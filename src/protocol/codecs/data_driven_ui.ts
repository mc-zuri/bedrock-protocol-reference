import type { PacketsOut } from '../packets.ts'

/** The screen of a script: the server keeps what it shows in a data store, by the name of the screen. */
export interface ScriptScreen { readonly id: number, readonly kind: string, /** Such as "custom_form_data_12", or before 1.26.70 with the paths apart. */ readonly data: string }

/** How often a value has been written: the client counts its own on from there. */
export interface Counts { readonly of: (name: string) => number }

const STORE = 'minecraft'

/** A button is pressed: the client writes a 1 to it. Until 1.26.60 the screen has a count of its own. */
export function pressButton (screen: ScriptScreen, button: string, counts: Counts, whole: boolean): PacketsOut['serverbound_data_store'] {
  const path = `${button}.onClick`, name = `${STORE}.${screen.data}.${path}`, count = counts.of(name) + 1
  if (whole) return { name, data: { type: 'double', value: 1 }, update_count: count }
  return { name: STORE, property: screen.data, path, data_type: 'double', data: 1, update_count: counts.of(`${STORE}.${screen.data}`), path_update_count: count }
}

export const screenClosed = ({ id }: ScriptScreen, byServer: boolean): PacketsOut['serverbound_data_driven_screen_closed'] => ({ form_id: id, close_reason: byServer ? 'programmaticclose' : 'clientcanceled' })
