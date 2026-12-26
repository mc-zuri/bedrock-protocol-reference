// Which forms packets have, and the fewest packets that have them all.
import type { Ingredient, ItemLike } from '../src/items.ts'
import type { Action, Request, Response, SlotRef } from '../src/requests.ts'

const sign = (id: number) => id < 0 ? 'pending' : id > 0 ? 'id' : 'none'
const size = (n: number) => n < 0 ? 'negative' : n > 127 ? 'large' : n > 1 ? 'many' : String(n)
const slot = (s: SlotRef) => `${s.container}${s.dynamicId ? '+bundle' : ''}:${sign(s.stackId)}`
const item = (i: ItemLike) => [size(i.count), i.metadata ? 'metadata' : '', i.nbt ? 'nbt ' + Object.keys(i.nbt.value) : '', i.blockId ? 'block' : '', i.canPlaceOn ? 'place' : '', i.canDestroy ? 'destroy' : '', i.name === 'shield' ? 'shield' : ''].join()
const ingredient = (i: Ingredient) => `${i.type} ${size(i.count)} ${'metadata' in i ? size(i.metadata ?? 32767) : ''}`

function * actionForms (action: Action): Generator<string> {
  yield action.type
  if ('source' in action) yield `${action.type} from ${slot(action.source)}`
  if ('destination' in action) { yield `${action.type} to ${slot(action.destination)}`; yield `${action.type} ${action.source.container} to ${action.destination.container}` }
  if ('count' in action) yield `${action.type} ${size(action.count)}`
  if ('times' in action) yield `${action.type} times ${size(action.times)}`
  if (action.type === 'results_deprecated') { yield `${action.items.length} results`; for (const i of action.items) yield `result ${item(i)}` }
  if (action.type === 'craft_recipe_auto') { yield `${action.ingredients.length} ingredients`; for (const i of action.ingredients) yield `ingredient ${ingredient(i)}` }
  if (action.type === 'beacon_payment') yield `beacon ${action.primary > 0} ${action.secondary > 0}`
  if (action.type === 'craft_grindstone_request') yield `grindstone ${size(action.cost)}`
  if (action.type === 'drop') yield `drop ${action.randomly}`
  if (action.type === 'create') yield `create ${action.result}`
  if (action.type === 'mine_block') yield `mine ${size(action.durability)}`
}

export function requestForms (requests: Request[]): string[] {
  return requests.flatMap(({ actions, names, cause }) => {
    const parts = actions.map(a => 'source' in a ? `${a.type} ${a.source.container}` : a.type)
    return [parts.filter((part, i) => part !== parts[i - 1]).join(' | '), `${names.length} names`, `cause ${cause}`, ...actions.flatMap(a => [...actionForms(a)])]
  }).concat(`${requests.length} requests`)
}

export const responseForms = (responses: Response[]): string[] => [`${responses.length} responses`, ...responses.flatMap(r => [`status ${r.status}`,
  ...r.slots.flatMap(s => [`${s.container} ${sign(s.stackId)} ${size(s.count)}`, `name ${s.name !== ''}`, `durability ${size(s.durability)}`])])]

/** Greedy: always the packet, by its hex, with the most new forms, the shorter one if two are equal. */
export function cover (packets: Map<string, string[]>): string[] {
  const missing = new Set([...packets.values()].flat())
  const chosen: string[] = []
  while (missing.size) {
    let best = '', most = 0
    for (const [hex, forms] of packets) {
      const n = new Set(forms.filter(f => missing.has(f))).size
      if (n > most || (n === most && n > 0 && hex.length < best.length)) { best = hex; most = n }
    }
    for (const form of packets.get(best) ?? []) missing.delete(form)
    chosen.push(best)
  }
  return chosen
}
