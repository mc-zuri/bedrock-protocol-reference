import type { Handler } from './handler.ts'

export const creativeContent: Handler<'creative_content'> = (state, packet) => {
  state.globals.creative = packet.items.flatMap(entry => {
    const id = entry.entry_id ?? entry.runtime_id ?? entry.stack_id
    const item = state.globals.items.read(entry.item)
    return id === undefined || !item ? [] : [{ id, item: { ...item, stackId: 0 } }]
  })
}
