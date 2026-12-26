// Makes test/fixtures/<version>.json: the fewest recorded packets that still have every form seen in the recordings.
//   node scripts/fixtures.ts <recordings> <index> [version...]
// <recordings> has <build>/**/*.proxy.bin of bedrock-observer; <index> has <build>.json with the version and, for each
// form of a request, a recording that has it.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { ItemCodec, type Ingredient, type ItemLike } from '../src/items.ts'
import { RequestCodec, type Action, type Request, type Response, type SlotRef } from '../src/requests.ts'
import { versionInfo } from '../src/version.ts'
import { Wire } from '../src/wire.ts'
import { recording } from './recording.ts'

const START_GAME = 11, ITEM_REGISTRY = 162, REQUEST = 147, RESPONSE = 148
const [recordings, index, ...only] = process.argv.slice(2)
const out = resolve(import.meta.dirname, '../test/fixtures')
mkdirSync(out, { recursive: true })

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

const responseForms = (responses: Response[]): string[] => [`${responses.length} responses`, ...responses.flatMap(r => [`status ${r.status}`,
  ...r.slots.flatMap(s => [`${s.container} ${sign(s.stackId)} ${size(s.count)}`, `name ${s.name !== ''}`, `durability ${size(s.durability)}`])])]

/** Greedy: always the packet with the most new forms, the shorter one if two are equal. */
function cover (packets: Map<string, string[]>): string[] {
  const missing = new Set([...packets.values()].flat())
  const chosen: string[] = []
  while (missing.size) {
    let best = '', most = 0
    for (const [hex, forms] of packets) {
      const n = new Set(forms.filter(f => missing.has(f))).size
      if (n > most || (n === most && n > 0 && hex.length < best.length)) { best = hex; most = n }
    }
    for (const form of packets.get(best)!) missing.delete(form)
    chosen.push(best)
  }
  return chosen
}

const builds = readdirSync(index).filter(f => /^1\..*\.json$/.test(f)).map(f => JSON.parse(readFileSync(join(index, f), 'utf8')))
for (const version of new Set<string>(builds.map(b => b.v))) {
  if (only.length && !only.includes(version)) continue
  const wire = new Wire(version)
  const items = new ItemCodec(versionInfo(version))
  const codec = new RequestCodec(items)
  const requests = new Map<string, string[]>(), responses = new Map<string, string[]>()
  // two builds of one version may number the items differently: the last one is used
  const build = builds.filter(b => b.v === version).at(-1)
  const files = new Set<string>(Object.values<any>(build.shapes).map(s => s.file))
  for (const file of files) {
    for (const { id, bytes } of recording(join(recordings, file))) {
      if (id === START_GAME || id === ITEM_REGISTRY) {
        const states = wire.read(bytes).params.itemstates
        if (states?.length) { items.register(states); wire.setShieldId(items.networkId('shield')) }
      } else if (id === REQUEST) requests.set(bytes.toString('hex'), requestForms(codec.read(wire.read(bytes).params)))
      else if (id === RESPONSE) responses.set(bytes.toString('hex'), responseForms(codec.readResponses(wire.read(bytes).params)))
    }
  }
  const chosen = cover(requests)
  const names = new Set(['shield'])
  for (const hex of chosen) for (const { actions } of codec.read(wire.read(Buffer.from(hex, 'hex')).params)) for (const a of actions) for (const i of 'items' in a ? a.items : 'ingredients' in a ? a.ingredients : []) if ('name' in i) names.add(i.name)
  const fixture = { version, build: build.b, items: Object.fromEntries([...names].sort().map(name => [name, items.networkId(name)])), requests: chosen, responses: cover(responses) }
  writeFileSync(join(out, `${version}.json`), JSON.stringify(fixture, null, 1) + '\n')
  console.log(version, build.b, `${files.size} recordings, ${requests.size} requests -> ${chosen.length}, ${responses.size} responses -> ${fixture.responses.length}`)
}
