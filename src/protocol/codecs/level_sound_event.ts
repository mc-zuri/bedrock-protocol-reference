import type { PacketsOut, Vec3 } from '../packets.ts'

/** Their numbers in 1.16.201, which has no names for them. */
const NUMBERS = { Hit: 1, Fall: 9, Land: 35, Splash: 27, Throw: 40, AttackNoDamage: 42, AttackStrong: 43 }
export type PlayerSound = Exclude<keyof typeof NUMBERS, 'Hit'> | ReturnType<typeof wearSound> | 'Disappeared' | 'Reappeared'

const MATERIALS = { leather: 'ArmorEquipLeather', chainmail: 'ArmorEquipChain', iron: 'ArmorEquipIron', golden: 'ArmorEquipGold', diamond: 'ArmorEquipDiamond', elytra: 'ArmorEquipElytra' } as const

/** What armor sounds like when the player puts it on. */
export const wearSound = (name: string) => MATERIALS[name.split('_')[0] as keyof typeof MATERIALS] ?? 'ArmorEquipGeneric'

const soundOf = (sound: PlayerSound | 'Hit', entity: string, position: Vec3, data: number, named: boolean): PacketsOut['level_sound_event'] => ({
  ...(named ? { sound_id: sound, extra_data: data } : { sound_id: NUMBERS[sound as keyof typeof NUMBERS], block_id: data }),
  position, entity_type: entity, is_baby_mob: false, is_global: false
}) as PacketsOut['level_sound_event']

/** A sound of the player that the client says itself. `data` is the block that it lands on, how loud it is, or -1 for armor, an attack and a death. */
export const playerSound = (sound: PlayerSound, position: Vec3, data: number, named: boolean): PacketsOut['level_sound_event'] => soundOf(sound, 'minecraft:player', position, data, named)

/** The hand hits the block that it breaks: from its middle. */
export const hitSound = ({ x, y, z }: Vec3, runtimeId: number, named: boolean): PacketsOut['level_sound_event'] => soundOf('Hit', '', { x: x + 0.5, y: y + 0.5, z: z + 0.5 }, runtimeId, named)
