import type { Build, To } from './action.ts'

/** Takes an item from the creative inventory, by its id there. The request says how many the entry has, whatever is taken. */
export const createItem: Build<To & { entry: number, count?: number }> = (draft, { entry: id, count, to }) => {
  const entry = draft.state.globals.creative.find(e => e.id === id)
  if (!entry) throw new Error(`The creative inventory has no entry ${id}`)
  draft.craft({ type: 'craft_creative', entry: id, times: 1 }, [entry.item], (count ?? entry.item.count) / entry.item.count).output(to)
}
