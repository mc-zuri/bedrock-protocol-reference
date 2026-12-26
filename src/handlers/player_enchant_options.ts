import type { Handler } from './handler.ts'

export const playerEnchantOptions: Handler<'player_enchant_options'> = (packet, state) => { state.enchantOptions = packet.options ?? packet.enchant_options ?? [] }
