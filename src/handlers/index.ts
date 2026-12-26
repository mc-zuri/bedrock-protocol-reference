// One file for each packet that changes the state.
import type { PacketsIn } from '../protocol/index.ts'
import type { Context, State } from '../state.ts'
import type { PacketIn } from '../wire.ts'
import { addEntity } from './add_entity.ts'
import { containerClose } from './container_close.ts'
import { containerOpen } from './container_open.ts'
import { containerSetData } from './container_set_data.ts'
import { correctPlayerMovePrediction } from './correct_player_move_prediction.ts'
import { craftingData } from './crafting_data.ts'
import { creativeContent } from './creative_content.ts'
import type { Handler } from './handler.ts'
import { inventoryContent } from './inventory_content.ts'
import { inventorySlot } from './inventory_slot.ts'
import { inventoryTransaction } from './inventory_transaction.ts'
import { itemRegistry } from './item_registry.ts'
import { itemStackResponse } from './item_stack_response.ts'
import { movePlayer } from './move_player.ts'
import { playerEnchantOptions } from './player_enchant_options.ts'
import { removeEntity } from './remove_entity.ts'
import { setPlayerGameType } from './set_player_game_type.ts'
import { startGame } from './start_game.ts'
import { updateBlock } from './update_block.ts'
import { updateEquipment } from './update_equipment.ts'
import { updateTrade } from './update_trade.ts'

export type { Handler }

export const handlers: { [Name in keyof PacketsIn]?: Handler<Name> } = {
  add_entity: addEntity,
  container_close: containerClose,
  container_open: containerOpen,
  container_set_data: containerSetData,
  correct_player_move_prediction: correctPlayerMovePrediction,
  crafting_data: craftingData,
  creative_content: creativeContent,
  inventory_content: inventoryContent,
  inventory_slot: inventorySlot,
  inventory_transaction: inventoryTransaction,
  item_registry: itemRegistry,
  item_stack_response: itemStackResponse,
  move_player: movePlayer,
  player_enchant_options: playerEnchantOptions,
  remove_entity: removeEntity,
  set_player_game_type: setPlayerGameType,
  start_game: startGame,
  update_block: updateBlock,
  update_equipment: updateEquipment,
  update_trade: updateTrade
}

/** Takes a packet of the server into the state. Packets without a handler change nothing. */
export function handlePacket<Name extends keyof PacketsIn> ({ name, params }: PacketIn<Name>, state: State, context: Context): void {
  const handler: Handler<Name> | undefined = handlers[name]
  handler?.(params, state, context)
}
