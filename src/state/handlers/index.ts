// Every handler by the name of its packet: the only place where a packet of the server changes the state.
import type { PacketsIn } from '../../protocol/packets.ts'
import type { PacketIn } from '../../protocol/wire.ts'
import { addEntity } from './add_entity.ts'
import { addItemEntity } from './add_item_entity.ts'
import { addPainting } from './add_painting.ts'
import { addPlayer } from './add_player.ts'
import { blockEntityData } from './block_entity_data.ts'
import { bossEvent } from './boss_event.ts'
import { blockEvent } from './block_event.ts'
import { cameraInstruction } from './camera_instruction.ts'
import { changeDimension } from './change_dimension.ts'
import { clientCacheMissResponse } from './client_cache_miss_response.ts'
import { clientboundCloseForm } from './clientbound_close_form.ts'
import { commandOutput } from './command_output.ts'
import { closeScriptScreen } from './clientbound_data_driven_ui_close_screen.ts'
import { showScriptScreen } from './clientbound_data_driven_ui_show_screen.ts'
import { clientboundDataStore } from './clientbound_data_store.ts'
import { clientboundMapItemData } from './clientbound_map_item_data.ts'
import { completedUsingItem } from './completed_using_item.ts'
import { containerClose } from './container_close.ts'
import { containerOpen } from './container_open.ts'
import { containerSetData } from './container_set_data.ts'
import { correctPlayerMovePrediction } from './correct_player_move_prediction.ts'
import { craftingData } from './crafting_data.ts'
import { creativeContent } from './creative_content.ts'
import type { Handler } from './handler.ts'
import { entityEvent } from './entity_event.ts'
import { inventoryContent } from './inventory_content.ts'
import { inventorySlot } from './inventory_slot.ts'
import { inventoryTransaction } from './inventory_transaction.ts'
import { gameRulesChanged } from './game_rules_changed.ts'
import { itemComponent } from './item_component.ts'
import { itemRegistry } from './item_registry.ts'
import { itemStackResponse } from './item_stack_response.ts'
import { levelChunk } from './level_chunk.ts'
import { levelEvent } from './level_event.ts'
import { levelSoundEvent } from './level_sound_event.ts'
import { mobArmorEquipment } from './mob_armor_equipment.ts'
import { mobEffect } from './mob_effect.ts'
import { mobEquipment } from './mob_equipment.ts'
import { modalFormRequest } from './modal_form_request.ts'
import { npcDialogue } from './npc_dialogue.ts'
import { serverSettingsResponse } from './server_settings_response.ts'
import { moveEntity } from './move_entity.ts'
import { moveEntityDelta } from './move_entity_delta.ts'
import { movePlayer } from './move_player.ts'
import { movementEffect } from './movement_effect.ts'
import { networkChunkPublisherUpdate } from './network_chunk_publisher_update.ts'
import { openSign } from './open_sign.ts'
import { playStatus } from './play_status.ts'
import { adventureSettings } from './adventure_settings.ts'
import { animate } from './animate.ts'
import { playerAction } from './player_action.ts'
import { playerArmorDamage } from './player_armor_damage.ts'
import { playerEnchantOptions } from './player_enchant_options.ts'
import { playerHotbar } from './player_hotbar.ts'
import { playerList } from './player_list.ts'
import { removeObjective } from './remove_objective.ts'
import { removeEntity } from './remove_entity.ts'
import { resourcePackStack } from './resource_pack_stack.ts'
import { resourcePacksInfo } from './resource_packs_info.ts'
import { respawn } from './respawn.ts'
import { setDisplayObjective } from './set_display_objective.ts'
import { setHealth } from './set_health.ts'
import { setScore } from './set_score.ts'
import { setDifficulty } from './set_difficulty.ts'
import { setEntityData } from './set_entity_data.ts'
import { setEntityLink } from './set_entity_link.ts'
import { setEntityMotion } from './set_entity_motion.ts'
import { setMovementAuthority } from './set_movement_authority.ts'
import { setPlayerGameType } from './set_player_game_type.ts'
import { setSpawnPosition } from './set_spawn_position.ts'
import { setTime } from './set_time.ts'
import { setTitle } from './set_title.ts'
import { startGame } from './start_game.ts'
import { subchunk } from './subchunk.ts'
import { syncWorldClocks } from './sync_world_clocks.ts'
import { takeItemEntity } from './take_item_entity.ts'
import { text } from './text.ts'
import { toastRequest } from './toast_request.ts'
import { transfer } from './transfer.ts'
import { updateAbilities } from './update_abilities.ts'
import { updateAttributes } from './update_attributes.ts'
import { updateBlock } from './update_block.ts'
import { updateBlockSynced } from './update_block_synced.ts'
import { updateEquipment } from './update_equipment.ts'
import { updateSubchunkBlocks } from './update_subchunk_blocks.ts'
import { unlockedRecipes } from './unlocked_recipes.ts'
import { updateTrade } from './update_trade.ts'
import { showCredits } from './show_credits.ts'
import { virtualContainerClose } from './virtual_container_close.ts'
import { virtualContainerOpen } from './virtual_container_open.ts'
import type { ClientState } from '../state.ts'
import { updatePlayerGameType } from './update_player_game_type.ts'

export const handlers: { readonly [Name in keyof PacketsIn]?: Handler<Name> } = {
  add_entity: addEntity,
  add_item_entity: addItemEntity,
  add_painting: addPainting,
  add_player: addPlayer,
  adventure_settings: adventureSettings,
  animate,
  block_entity_data: blockEntityData,
  block_event: blockEvent,
  boss_event: bossEvent,
  camera_instruction: cameraInstruction,
  change_dimension: changeDimension,
  client_cache_miss_response: clientCacheMissResponse,
  clientbound_close_form: clientboundCloseForm,
  command_output: commandOutput,
  completed_using_item: completedUsingItem,
  clientbound_data_driven_ui_close_screen: closeScriptScreen,
  clientbound_data_driven_ui_show_screen: showScriptScreen,
  clientbound_data_store: clientboundDataStore,
  clientbound_map_item_data: clientboundMapItemData,
  container_close: containerClose,
  container_open: containerOpen,
  container_set_data: containerSetData,
  correct_player_move_prediction: correctPlayerMovePrediction,
  crafting_data: craftingData,
  creative_content: creativeContent,
  inventory_content: inventoryContent,
  inventory_slot: inventorySlot,
  inventory_transaction: inventoryTransaction,
  game_rules_changed: gameRulesChanged,
  item_component: itemComponent,
  item_registry: itemRegistry,
  item_stack_response: itemStackResponse,
  level_chunk: levelChunk,
  level_event: levelEvent,
  level_sound_event: levelSoundEvent,
  mob_armor_equipment: mobArmorEquipment,
  mob_effect: mobEffect,
  entity_event: entityEvent,
  mob_equipment: mobEquipment,
  modal_form_request: modalFormRequest,
  move_entity: moveEntity,
  move_entity_delta: moveEntityDelta,
  move_player: movePlayer,
  movement_effect: movementEffect,
  network_chunk_publisher_update: networkChunkPublisherUpdate,
  npc_dialogue: npcDialogue,
  open_sign: openSign,
  play_status: playStatus,
  player_action: playerAction,
  player_armor_damage: playerArmorDamage,
  player_enchant_options: playerEnchantOptions,
  player_hotbar: playerHotbar,
  player_list: playerList,
  remove_entity: removeEntity,
  remove_objective: removeObjective,
  resource_pack_stack: resourcePackStack,
  resource_packs_info: resourcePacksInfo,
  respawn,
  server_settings_response: serverSettingsResponse,
  set_difficulty: setDifficulty,
  set_display_objective: setDisplayObjective,
  set_entity_data: setEntityData,
  set_entity_link: setEntityLink,
  set_entity_motion: setEntityMotion,
  set_health: setHealth,
  set_movement_authority: setMovementAuthority,
  set_player_game_type: setPlayerGameType,
  set_score: setScore,
  set_spawn_position: setSpawnPosition,
  set_time: setTime,
  set_title: setTitle,
  start_game: startGame,
  subchunk,
  sync_world_clocks: syncWorldClocks,
  take_item_entity: takeItemEntity,
  text,
  toast_request: toastRequest,
  transfer,
  update_abilities: updateAbilities,
  update_attributes: updateAttributes,
  update_block: updateBlock,
  update_block_synced: updateBlockSynced,
  update_equipment: updateEquipment,
  update_player_game_type: updatePlayerGameType,
  update_subchunk_blocks: updateSubchunkBlocks,
  show_credits: showCredits,
  unlocked_recipes: unlockedRecipes,
  update_trade: updateTrade,
  virtual_container_close: virtualContainerClose,
  virtual_container_open: virtualContainerOpen
}

/** Takes a packet of the server into the state. One without a handler changes nothing; what a handler fails at is in `problems`. */
export function applyPacket<Name extends keyof PacketsIn> (state: ClientState, { name, params }: PacketIn<Name>): void {
  const handler: Handler<Name> | undefined = handlers[name]
  try { handler?.(state, params) } catch (error) { state.problems.push(error as Error) }
}
