import type { PacketsOut, Vec3 } from '../packets.ts'

/** Their numbers in 1.16.201, which has no names for them. */
const NUMBERS = { Fall: 9, Land: 35, Splash: 27 }
export type PlayerSound = keyof typeof NUMBERS | ReturnType<typeof wearSound>

const MATERIALS = { leather: 'ArmorEquipLeather', chainmail: 'ArmorEquipChain', iron: 'ArmorEquipIron', golden: 'ArmorEquipGold', diamond: 'ArmorEquipDiamond', elytra: 'ArmorEquipElytra' } as const

/** What armor sounds like when the player puts it on. */
export const wearSound = (name: string) => MATERIALS[name.split('_')[0] as keyof typeof MATERIALS] ?? 'ArmorEquipGeneric'

/** A sound of the player that the client says itself. `data` is the block that it lands on, how loud it is, or -1 for armor. */
export const playerSound = (sound: PlayerSound, position: Vec3, data: number, named: boolean): PacketsOut['level_sound_event'] => ({
  ...(named ? { sound_id: sound, extra_data: data } : { sound_id: NUMBERS[sound as keyof typeof NUMBERS], block_id: data }),
  position, entity_type: 'minecraft:player', is_baby_mob: false, is_global: false
}) as PacketsOut['level_sound_event']
