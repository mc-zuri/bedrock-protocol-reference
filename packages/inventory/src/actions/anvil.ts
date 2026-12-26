import { compound, compoundIn, string } from '@bedrock-reference/core/nbt'
import type { Build, To } from './action.ts'
import { customName, withTags } from './result.ts'
import { ANVIL } from './slots.ts'

/** Takes the item in the anvil, repaired or combined with `count` of the material, and with a new name. */
export const combineInAnvil: Build<To & { count?: number, name?: string | undefined }> = (draft, { count = 0, name, to }) => {
  const input = draft.need(ANVIL.input)
  const { items, version } = draft.context
  // before 1.19.50 the client always says the name, changed or not
  const text = name ?? (version.protocol < 560 ? customName(input) ?? items.displayName(input.name) : undefined)
  if (text !== undefined) { draft.names.push(text); draft.cause = 'anvil_text' }
  const result = name === undefined ? input : withTags(input, { ...input.nbt?.value, display: compound({ ...compoundIn(input.nbt?.value['display']), Name: string(name) }) })
  draft.craft({ type: 'optional', recipe: 0, name: 0 }, [result], 1, 0)
  if (count) draft.consume(ANVIL.material, count)
  draft.consume(ANVIL.input, input.count).output(to)
}
