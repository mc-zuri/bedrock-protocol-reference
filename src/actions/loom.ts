import type { BannerPattern } from '../protocol/enums.ts'
import type { Build, To } from './action.ts'
import { LOOM } from './slots.ts'
import type { Item } from '../protocol/items.ts'
import { compounds, compoundsIn, int, root, string } from '../protocol/nbt.ts'

const DYES = ['black', 'red', 'green', 'brown', 'blue', 'purple', 'cyan', 'light_gray', 'gray', 'pink', 'lime', 'yellow', 'light_blue', 'magenta', 'orange', 'white']
const OLD_DYES: Record<string, number> = { ink_sac: 0, cocoa_beans: 3, lapis_lazuli: 4, bone_meal: 15 }
/** The dyes of 1.16 that are not the item they were: by metadata. */
const NEW_DYES: Record<number, number> = { 16: 0, 17: 3, 18: 4, 19: 15 }

/** The patterns that the loom shows when no banner pattern item is in it, in the order of their buttons. */
export const LOOM_PATTERNS: readonly BannerPattern[] = [
  'bo', 'mc', 'cr', 'ld', 'rud', 'lud', 'rd', 'gra', 'gru', 'hh', 'hhb', 'vh', 'vhr', 'mr', 'ss', 'bl', 'br', 'tl', 'tr', 'sc', 'bs', 'cs',
  'dls', 'drs', 'ls', 'ms', 'rs', 'ts', 'bt', 'tt', 'bts', 'tts'
]

/** Adds a pattern to the banner. `pattern` is its code, such as "bo" for a border. */
export const applyPattern: Build<To & { pattern: BannerPattern }> = (draft, { pattern, to }) => {
  const { name, metadata, nbt } = draft.need(LOOM.input)
  const color = colorOf(draft.need(LOOM.dye))
  const { version } = draft.state.globals
  const { Patterns, Type, ...tags } = nbt?.value ?? {}
  const patterns = [...compoundsIn(Patterns), { Color: int(color), Pattern: string(pattern) }]
  draft.craft(version.actions.has('craft_loom_request') ? { type: 'craft_loom_request', pattern, times: 1 } : { type: 'non_implemented' },
    [{ name, metadata, count: 1, nbt: root({ ...tags, Patterns: compounds(patterns), ...((Type || version.protocol >= 671) && { Type: Type ?? int(0) }) }) }])
    .consume(LOOM.input).consume(LOOM.dye).output(to)
}

/** The number of a dye's color: black is 0, white 15. Old versions keep it in the metadata, and have ink for black. */
function colorOf ({ name, metadata }: Item): number {
  if (name === 'dye') return metadata > 15 ? NEW_DYES[metadata] ?? 0 : metadata
  const color = DYES.indexOf(name.replace(/_dye$/, ''))
  return color >= 0 ? color : OLD_DYES[name] ?? 0
}
