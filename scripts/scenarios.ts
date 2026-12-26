// Makes test/scenarios/<version>.json: states of the vanilla client, what it did in them and the packet that it sent.
//   node scripts/scenarios.ts <recordings> [version...]
// <recordings> has <scenario>/<build>-<scenario>.proxy.bin of bedrock-observer. Every packet is compared with the one
// that this client makes; the file gets the fewest that have every form, and the differences are printed.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Ingredient } from '../src/items.ts'
import { blockKey, type State } from '../src/state.ts'
import { packetOf, toJson, type Scenario, type ScenarioFile, type StateData, type Step } from '../test/scenario.ts'
import { cover, requestForms } from './forms.ts'
import { replay, type Moment } from './replay.ts'

const [recordings, ...only] = process.argv.slice(2)
if (!recordings) throw new Error('Give the folder of the recordings')
const out = resolve(import.meta.dirname, '../test/scenarios')
mkdirSync(out, { recursive: true })

const FOLDERS = /^(reduced_\w+|containers_(horse|trading|crafter|inventory))$/
const files = readdirSync(recordings).filter(folder => FOLDERS.test(folder)).flatMap(folder => readdirSync(join(recordings, folder)).filter(f => f.endsWith('.proxy.bin')).map(f => ({ folder, file: join(recordings, folder, f), build: f.slice(0, f.indexOf('-')) })))
/** The builds of each version: scripts/fixtures.ts has written one down, and others have the same network version. */
const fixtures = resolve(import.meta.dirname, '../test/fixtures')
const recorded = Map.groupBy(files, f => f.build)
const builds = readdirSync(fixtures).map(f => {
  const { version, build }: ScenarioFile = JSON.parse(readFileSync(join(fixtures, f), 'utf8'))
  const same = [build, ...[...recorded.keys()].filter(b => b.startsWith(`${version}.`))]
  return [version, same.reduce((a, b) => (recorded.get(b)?.length ?? 0) > (recorded.get(a)?.length ?? 0) ? b : a)] as const // the one with the most recordings
})

/** Why the vanilla client's packet is another one, where that is known. */
function excuse ({ step, request, state, context, wire, bytes }: Moment): string | undefined {
  if (!step) return 'an action that this client does not have'
  if ('packet' in step) {
    if (step.packet === 'containerClose') return 'the server had closed the screen before'
    // the same item and block in another form is a mistake of this client
    const [said, mine] = [wire.read(bytes), wire.read(wire.write(packetOf(step, state, context)))].map(packet => {
      if (packet.name === 'mob_equipment') return toJson([packet.params.selected_slot, context.items.read(packet.params.item)])
      const used = packet.name === 'inventory_transaction' ? packet.params.transaction.transaction_data : undefined
      return used && 'block_runtime_id' in used ? toJson([used.block_runtime_id, context.items.read(used.held_item)]) : ''
    })
    return said === mine ? undefined : 'what the hand holds, or the block, had changed in the same tick'
  }
  if ((step.action === 'craftFromGrid' || step.action === 'craftFromBook') && state.recipes.find(r => r.id === step.args.recipe)?.kind === 'multi') return 'a recipe whose result only the game knows'
  if (step.action === 'move' && request?.actions[0]?.type === 'place' && step.args.to.container === 'cursor') return 'dragging puts items back on the cursor'
  if (['1.21.0', '1.21.2', '1.21.20', '1.21.30'].includes(context.version.version) && !state.recipes.some(r => 'recipe' in step.args && r.id === step.args.recipe)) return 'minecraft-data reads the ids of the recipes that dye a shulker box wrongly'
  const own = request?.id ?? 0
  const pending = request?.actions.some(a => ('source' in a && a.source.stackId < 0 && a.source.stackId !== own) || ('destination' in a && a.destination.stackId < 0 && a.destination.stackId !== own))
  return pending ? 'a request before the answer to the last one' : undefined
}

/** The part of the state that a step needs. */
function dataOf (step: Step, state: State): StateData {
  const { entityId, position, selected, lastRequest, window, inventory, enchantOptions, offers } = state
  if ('packet' in step) {
    const hand = `inventory ${step.packet === 'selectSlot' ? step.slot : selected}`, held = inventory.slots.get(hand)
    const slots = held && { slots: { [hand]: held } }
    switch (step.packet) {
      case 'openInventory': return { entityId }
      case 'containerClose': return window ? { window: { id: window.id, type: window.type } } : {}
      case 'selectSlot': return { entityId, ...slots }
      case 'clickBlock': return { position, selected, ...slots, blocks: { [blockKey(step.position)]: state.blocks.get(blockKey(step.position)) ?? 0 } }
    }
  }
  const recipes = 'recipe' in step.args ? state.recipes.filter(r => 'recipe' in step.args && r.id === step.args.recipe)
    : step.action === 'smithItem' ? state.recipes.filter(r => r.station === 'smithing_table') : step.action === 'drawMap' ? state.recipes.filter(r => r.station === 'cartography_table') : []
  return {
    lastRequest,
    ...(window && { window: { id: window.id, type: window.type } }),
    slots: Object.fromEntries(inventory.slots),
    ...(recipes.length && { recipes }),
    ...(step.action === 'enchantItem' && { enchantOptions }),
    ...(step.action === 'buy' && { offers }),
    ...(step.action === 'createItem' && { creative: state.creative.filter(e => e.id === step.args.entry) })
  }
}

/** The recipes of a station are many: only the ones that the items in it fit are kept. */
const fits = (names: Set<string>) => ({ ingredients }: { ingredients: Ingredient[] }) => ingredients.every(i => i.type !== 'item' || names.has(i.name))

for (const [version, build] of builds) {
  if (only.length && !only.includes(version)) continue
  const found = new Map<string, Scenario>(), forms = new Map<string, string[]>()
  const ids = new Map<string, number>(), made = new Map<string, string[]>() // the items of each packet, by its hex
  const differences = new Map<string, number>()
  let same = 0
  for (const { file, folder } of files.filter(f => f.build === build)) {
    for (const moment of replay(file, version)) {
      const { step, state, context, wire, bytes, name, request } = moment
      let error = ''
      try {
        if (step && !wire.write(packetOf(step, state, context)).equals(bytes)) error = 'other bytes'
      } catch (e) { error = e instanceof Error ? e.message : String(e) }
      const kind = step ? ('action' in step ? step.action : step.packet) : name
      if (error || !step) {
        const reason = `${kind}: ${excuse(moment) ?? `NOT EXPLAINED (${folder}) ${error.replace(/\d+/g, '#')}`}`
        differences.set(reason, (differences.get(reason) ?? 0) + 1)
        continue
      }
      same++
      const hex = bytes.toString('hex')
      if (found.has(hex)) continue
      const window = state.window?.type ?? 'none'
      const held = 'packet' in step && 'slot' in step ? state.inventory.slots.get(`inventory ${step.slot}`) : undefined
      forms.set(hex, request ? [...requestForms([request]).filter(f => f !== '1 requests').map(f => `${kind} ${f}`), `${kind} in ${window}`] : [kind, `${kind} ${held ? `item ${held.nbt !== undefined} ${held.blockId !== undefined}` : 'nothing'}`])
      const data = dataOf(step, state)
      if (data.recipes && !('recipe' in ('args' in step ? step.args : {}))) data.recipes = data.recipes.filter(fits(new Set(Object.values(data.slots ?? {}).map(i => i.name))))
      found.set(hex, { name: `${kind} in ${window}`, state: structuredClone(data), step: structuredClone(step), packet: hex })
      for (const text of toJson([data, request]).matchAll(/"name":"([^"]+)"/g)) {
        if (!text[1] || !context.items.has(text[1])) continue
        ids.set(text[1], context.items.networkId(text[1]))
        made.set(hex, [...made.get(hex) ?? [], text[1]])
      }
      if (context.items.has('shield')) ids.set('shield', context.items.networkId('shield'))
    }
  }
  const scenarios = cover(forms).map(hex => found.get(hex)).filter(s => s !== undefined).sort((a, b) => a.name.localeCompare(b.name))
  const used = new Set(['shield', ...scenarios.flatMap(s => made.get(s.packet) ?? [])])
  const data: ScenarioFile = { version, build, items: Object.fromEntries([...ids].filter(([name]) => used.has(name)).sort()), scenarios: [] }
  writeFileSync(join(out, `${version}.json`), `${toJson(data).slice(0, -2)}\n${scenarios.map(toJson).join(',\n')}\n]}\n`)
  console.log(`${version} (${build}): ${same} the same, ${scenarios.length} kept\n${[...differences].map(([what, n]) => `  ${n} ${what}\n`).join('')}`)
}
