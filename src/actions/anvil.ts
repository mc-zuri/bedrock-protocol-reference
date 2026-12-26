import type { Build, To } from './action.ts'
import { customName } from './result.ts'
import { ANVIL } from './slots.ts'

/** Takes the item in the anvil, repaired or combined with `count` of the material, and with a new name. */
export const combineInAnvil: Build<To & { count?: number, name?: string | undefined }> = (draft, { count = 0, name, to }) => {
  const input = draft.need(ANVIL.input)
  const { items, version } = draft.state.globals
  // before 1.19.50 the client always says the name, changed or not
  const text = name ?? (version.protocol < 560 ? customName(input) ?? items.displayName(input.name) : undefined)
  if (text !== undefined) { draft.names.push(text); draft.cause = 'anvil_text' }
  draft.craft({ type: 'optional', recipe: 0, name: 0 }, [input], 1, 0) // the server's answer has the new name
  if (count) draft.consume(ANVIL.material, count)
  draft.consume(ANVIL.input, input.count).output(to)
}
