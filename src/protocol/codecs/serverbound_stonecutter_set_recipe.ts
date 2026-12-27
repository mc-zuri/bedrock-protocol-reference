import type { PacketsOut, WindowId } from '../packets.ts'

/** Which of the recipes for what is in the stonecutter the client has chosen. */
export const chooseStone = (window: { readonly id: WindowId }, index: number): PacketsOut['serverbound_stonecutter_set_recipe'] =>
  ({ container_id: Number(window.id), recipe_index: index })
