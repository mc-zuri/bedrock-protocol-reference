import type { Handler } from './handler.ts'

export const playerEnchantOptions: Handler<'player_enchant_options'> = (state, packet) => { state.screen.enchantOptions = packet.options ?? packet.enchant_options ?? [] }
