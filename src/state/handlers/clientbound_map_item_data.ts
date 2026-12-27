import type { Handler } from './handler.ts'

/** Whoever first hears of a map by its picture asks for the rest. */
export const clientboundMapItemData: Handler<'clientbound_map_item_data'> = ({ maps }, { map_id: id, pixels, texture }) => {
  if (id === undefined || maps.known.has(id)) return
  maps.known.add(id)
  if (pixels ?? texture) maps.wanted.push(id)
}
