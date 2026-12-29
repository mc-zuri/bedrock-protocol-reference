import { applyUpdate, erase } from '../script-screen.ts'
import type { Handler } from './handler.ts'

/** What the screens of scripts show, and how often it has been written. Until 1.26.60 the name is in three parts. */
export const clientboundDataStore: Handler<'clientbound_data_store'> = ({ forms: { counts, values } }, { updates = [] }) => {
  for (const { change_type: change, name, property, path, update_count: count = 0, path_update_count: own, ...update } of updates) {
    const whole = [name, property].filter(Boolean).join('.')
    if (change === 'removal') {
      counts.delete(whole)
      erase(values, whole)
      continue
    }
    applyUpdate(values, whole, { ...update, path })
    counts.set(whole, count)
    if (path) counts.set(`${whole}.${path}`, own ?? count)
  }
}
