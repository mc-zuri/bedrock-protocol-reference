import { numberIn, stringIn } from '../nbt.ts'
import type { NBT, PacketsOut, Vec3 } from '../packets.ts'

const ROTATIONS = ['none', '90_deg', '180_deg', '270_deg'] as const, MIRRORS = ['none', 'x_axis', 'z_axis', 'both_axes'] as const, ANIMATIONS = ['none', 'layers', 'blocks'] as const

/** What a structure block has that nobody has set up: until 1.26.60 it is empty. */
const NEW = { data: 1, showBoundingBox: 1, xStructureSize: 5, yStructureSize: 5, zStructureSize: 5, yStructureOffset: -1, integrity: 100 } as const

/** The screen of a structure block closes: all that it shows. */
export function structureBlock (position: Vec3, nbt: NBT | undefined, editor: bigint, protocol: number): PacketsOut['structure_block_update'] {
  const defaults: Readonly<Record<string, number>> = protocol >= 2259 ? NEW : {}
  const number = (name: string): number => numberIn(nbt?.value[name]) ?? defaults[name] ?? 0, is = (name: string): boolean => number(name) !== 0, text = (name: string): string => stringIn(nbt?.value[name]) ?? ''
  const size = { x: number('xStructureSize'), y: number('yStructureSize'), z: number('zStructureSize') }
  return {
    position,
    structure_name: text('structureName'),
    // from 1.26.40 it is only there when it says something
    ...(protocol < 2168 && { filtered_structure_name: '' }),
    data_field: text('dataField'),
    include_players: is('includePlayers'),
    show_bounding_box: is('showBoundingBox'),
    structure_block_type: number('data'),
    settings: {
      palette_name: 'default',
      ignore_entities: is('ignoreEntities'),
      ignore_blocks: is('removeBlocks'),
      non_ticking_players_and_ticking_areas: true,
      size,
      structure_offset: { x: number('xStructureOffset'), y: number('yStructureOffset'), z: number('zStructureOffset') },
      last_editing_player_unique_id: editor,
      rotation: ROTATIONS[number('rotation')]!,
      mirror: MIRRORS[number('mirror')]!,
      animation_mode: ANIMATIONS[number('animationMode')]!,
      animation_duration: number('animationSeconds'),
      integrity: number('integrity'),
      seed: number('seed'),
      pivot: { x: (size.x - 1) / 2, y: (size.y - 1) / 2, z: (size.z - 1) / 2 }
    },
    redstone_save_mode: number('redstoneSaveMode'),
    should_trigger: false,
    water_logged: false,
    keep_structure_void: false
  }
}
