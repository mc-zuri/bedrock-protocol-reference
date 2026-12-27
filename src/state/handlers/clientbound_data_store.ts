import type { Handler } from './handler.ts'

/** What the screens of scripts show. Only how often it has been written is kept. Until 1.26.60 the name is in three parts. */
export const clientboundDataStore: Handler<'clientbound_data_store'> = ({ forms: { counts } }, { updates = [] }) => {
  for (const { change_type: change, name, property, path, update_count: count = 0, path_update_count: own } of updates) {
    const whole = [name, property].filter(Boolean).join('.')
    if (change === 'removal') { counts.delete(whole); continue }
    counts.set(whole, count)
    if (path) counts.set(`${whole}.${path}`, own ?? count)
  }
}
