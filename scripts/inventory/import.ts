// Makes test cases of recordings of bedrock-observer: test/fixtures/inventory/<version>/<action>.json
//   npm run import:inventory -- [--replace] [--version <version>] <recording or folder>...
// It plays each *.proxy.bin through the handlers, compares every packet of the vanilla client with the one that this client
// makes, and adds the fewest cases that have every form which the fixtures do not have yet. --replace starts from none.
// The version of a recording is read from it. What differs from the vanilla client is printed.
import { existsSync, globSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import type { PacketsIn, PacketsSent } from '../../src/protocol/packets.ts'
import { readRequests, readResponses } from '../../src/protocol/requests.ts'
import { enumOf, findField, schemaOf } from '../../src/protocol/schema.ts'
import { Wire, type AnyPacket } from '../../src/protocol/wire.ts'
import type { Globals } from '../../src/state/state.ts'
import { blockKey } from '../../src/state/world.ts'
import { cover } from '../../test/support/cover.ts'
import { play, setup, type Case, type CaseFile, type CaseState, type StateData, type Step } from '../../test/support/inventory-case.ts'
import { fromJson, toJson, toPrettyJson } from '../../test/support/json.ts'
import { versionOf } from '../../test/support/recording.ts'
import { replay, type Exchange } from './replay.ts'
import { aloneForms, shorten } from './part.ts'
import { requestForms, responseForms } from './forms.ts'

const { values: { replace, version: only }, positionals } = parseArgs({ allowPositionals: true, options: { replace: { type: 'boolean', default: false }, version: { type: 'string' } } })
if (!positionals.length) throw new Error('Give recordings, or folders that have some')
/** The screens of the education edition are not covered. */
const EDUCATION = /lab_?table|mat(erial_)?reduce|compound_?creator|element_?constructor/
const fixtures = resolve(import.meta.dirname, '../../test/fixtures/inventory')

// (npm runs this in the folder of the package)
const files = positionals.map(path => resolve(process.env['INIT_CWD'] ?? '.', path)).flatMap(path => statSync(path).isDirectory() ? globSync('**/*.proxy.bin', { cwd: path }).map(f => join(path, f)) : [path]).sort()
const recorded = Map.groupBy(files, versionOf)
for (const file of recorded.get(undefined) ?? []) console.log(`Of a version that is not covered: ${file}`)

/** Why the vanilla client's packet is another one, where that is known. */
function excuse ({ steps, requests, state, sent }: Exchange, wire: Wire, globals: Globals): string | undefined {
  for (const [i, step] of steps.entries()) {
    if (!step) return 'an action that this client does not have'
    if (step.action === 'closeScreen') return 'the server had closed the screen before'
    if (step.action === 'select' || step.action === 'clickBlock') {
      // the same item and block in another form is a mistake of this client
      const [said, mine] = [wire.read(sent), wire.read(wire.write(play({ state: dataOf([step], state), actions: [step] }, [], globals).packet))].map(packet => {
        if (packet.name === 'mob_equipment') return toJson([packet.params.selected_slot, globals.items.read(packet.params.item)])
        const used = packet.name === 'inventory_transaction' ? packet.params.transaction.transaction_data : undefined
        return used && 'block_runtime_id' in used ? toJson([used.block_runtime_id, globals.items.read(used.held_item)]) : ''
      })
      return said === mine ? undefined : 'what the hand holds, or the block, had changed in the same tick'
    }
    if ((step.action === 'craftFromGrid' || step.action === 'craftFromBook') && state.globals.recipes.find(r => r.id === step.args.recipe)?.kind === 'multi') return 'a recipe whose result only the game knows'
    if (step.action === 'move' && requests[i]?.actions[0]?.type === 'place' && step.args.to.container === 'cursor') return 'dragging puts items back on the cursor'
  }
  const pending = requests.some(({ id, actions }) => actions.some(a => ('source' in a && a.source.stackId < 0 && a.source.stackId !== id) || ('destination' in a && a.destination.stackId < 0 && a.destination.stackId !== id)))
  return pending ? 'a request before the answer to the last one' : undefined
}

/** The part of the state that steps can need. */
function dataOf (steps: Step[], state: CaseState): StateData {
  const { player: { entityId, position, selected }, requests: { last: lastRequest }, screen: { window, enchantOptions, offers }, inventory } = state
  const slots = Object.fromEntries(inventory.slots), screen = window && { window: { id: window.id, type: window.type, ...(Object.keys(window.data).length && { data: window.data }) } }
  const [first] = steps
  switch (first?.action) {
    case 'openInventory': return { entityId, slots }
    case 'closeScreen': return { ...screen, slots }
    case 'select': return { entityId, slots }
    case 'clickBlock': return { position, selected, slots, blocks: { [blockKey(first.args.position)]: state.blocks[blockKey(first.args.position)] ?? 0 } }
    default: break
  }
  const has = (name: Step['action']) => steps.some(s => s.action === name)
  const named = new Set(steps.flatMap(s => 'recipe' in s.args ? [s.args.recipe, ...('like' in s.args && s.args.like !== undefined ? [s.args.like] : [])] : []))
  const names = new Set([...inventory.slots.values()].map(i => i.name))
  const station = (name: string) => state.globals.recipes.filter(r => r.station === name && r.ingredients.every(i => i.type !== 'item' || names.has(i.name)))
  const recipes = [...state.globals.recipes.filter(r => named.has(r.id)), ...(has('smithItem') ? station('smithing_table') : []), ...(has('drawMap') ? station('cartography_table') : [])]
  const entries = new Set(steps.flatMap(s => s.action === 'createItem' ? [s.args.entry] : []))
  return {
    lastRequest,
    ...screen,
    slots,
    ...(recipes.length && { recipes }),
    ...(enchantOptions.length && { enchantOptions }),
    ...(has('buy') && { offers }),
    ...(entries.size && { creative: state.globals.creative.filter(e => entries.has(e.id)) })
  }
}

const normal = (value: unknown) => fromJson(toJson(value))

/** Leaves out of the state what changes nothing. */
function minimal (found: Case, sent: string, answers: AnyPacket[], wire: Wire, globals: Globals): StateData {
  const { state = {}, actions = [], after } = found
  const works = (tried: StateData) => {
    try {
      const played = play({ state: tried, actions }, after ? answers : [], globals)
      return wire.write(played.packet).toString('hex') === sent && (!after || isDeepStrictEqual(normal(played.after), normal(after)))
    } catch { return false }
  }
  let left = state
  for (const slot of Object.keys(state.slots ?? {})) {
    const { [slot]: _, ...slots } = left.slots ?? {}
    if (works({ ...left, slots })) left = { ...left, slots }
  }
  for (const list of ['recipes', 'offers'] as const) {
    // an offer is known by its number: only the ones after it can go
    for (const entry of [...state[list] ?? []].reverse()) {
      const tried = { ...left, [list]: (left[list] as unknown[]).filter(e => e !== entry) }
      if (works(tried)) left = tried
    }
  }
  if (left.enchantOptions) {
    const { enchantOptions: _, ...rest } = left
    if (works(rest)) left = rest
  }
  if (left.window?.data) {
    const { data: _, ...window } = left.window
    if (works({ ...left, window })) left = { ...left, window }
  }
  if (left.slots && !Object.keys(left.slots).length) { const { slots: _, ...rest } = left; left = rest }
  return left
}

/** The items that a case names, with their ids. */
function itemsOf (found: Case, names: ReadonlyMap<number, string>, { items }: Globals): Record<string, number> {
  const used = new Set(['shield'])
  const text = toJson(found)
  for (const [, id] of text.matchAll(/"network_id":(-?\d+)/g)) used.add(names.get(Number(id)) ?? '')
  for (const [, name = ''] of text.matchAll(/"name":"(?:minecraft:)?([^"]+)"/g)) used.add(name)
  return Object.fromEntries([...used].filter(name => name && items.has(name)).sort().map(name => [name, items.networkId(name)]))
}

/** Every form that a case has: of its actions, and of its packets. */
function formsOf ({ alone, actions, packets, after, state }: Case, wire: Wire, globals: Globals): string[] {
  if (alone) return packets.flatMap(({ hex }) => aloneForms(wire.read(Buffer.from(hex, 'hex'))))
  const forms = packets.flatMap(({ from, hex }) => {
    const { name, params } = wire.read(Buffer.from(hex, 'hex'))
    if (name === 'item_stack_request' && from === 'client') return requestForms(readRequests(params as PacketsSent['item_stack_request'], globals))
    if (name === 'item_stack_response') return responseForms(readResponses(params as PacketsIn['item_stack_response'], globals.version))
    return [`${from} ${name}`]
  })
  if (!actions) return forms
  const asked = packets.slice(0, 1).flatMap(({ hex }) => {
    const { name, params } = wire.read(Buffer.from(hex, 'hex'))
    return name === 'item_stack_request' ? requestForms(readRequests(params as PacketsSent['item_stack_request'], globals)) : []
  })
  const kind = actions.map(a => a.action).filter((a, i, all) => all.indexOf(a) === i).join(' and ')
  const [first] = actions
  const held = first?.action === 'select' ? state?.slots?.[`inventory ${first.args.slot}`] : first?.action === 'clickBlock' ? state?.slots?.[`inventory ${state.selected ?? 0}`] : undefined
  return [...forms, ...asked.map(form => `${kind} ${form}`), `${kind} in ${state?.window?.type ?? 'none'}`, `${kind} opens ${after?.window?.type ?? 'nothing'}`, `${kind} holds ${held ? `item ${held.nbt !== undefined} ${held.blockId !== undefined}` : 'nothing'}`]
}

const packetsOf = (exchange: Exchange, wire: Wire): Case['packets'] => [exchange.sent, ...exchange.received].map((bytes, i) => {
  const { name, params } = wire.read(bytes)
  return { from: i ? 'server' : 'client', name, params, hex: bytes.toString('hex') }
})

interface Candidate { exchange: Exchange, wire: Wire, globals: Globals, names: ReadonlyMap<number, string>, recording: string, forms: string[], note?: string, steps?: Step[], after?: Case['after'] }

function importInto (version: string, recordings: string[]): void {
  const folder = join(fixtures, version)
  const kept: Case[] = replace || !existsSync(folder) ? [] : readdirSync(folder).flatMap(f => (fromJson(readFileSync(join(folder, f), 'utf8')) as CaseFile).cases)
  const reader = new Wire(version)
  const had = new Set(kept.flatMap(c => { const { wire, globals } = setup(version, c.items, reader); return formsOf(c, wire, globals) }))
  // the best ones first: the whole exchange, one without its answer, and packets that no action of this client makes
  const [whole, unanswered, unexplained] = [new Map<string, Candidate>(), new Map<string, Candidate>(), new Map<string, Candidate>()]
  const differences = new Map<string, number>()
  const count = (what: string) => differences.set(what, (differences.get(what) ?? 0) + 1)
  let same = 0
  const single: Case[] = []
  for (const file of recordings) {
    const { wire, globals, exchanges, unread, alone } = replay(file, version)
    const names = new Map<number, string>()
    const recording = basename(file, '.proxy.bin').replace('-', ' ')
    for (const exchange of exchanges) {
      const places = exchange.requests.flatMap(r => r.actions).flatMap(a => [...('source' in a ? [a.source.container] : []), ...('destination' in a ? [a.destination.container] : [])])
      if ([exchange.state.screen.window?.type ?? '', exchange.after.window?.type ?? '', ...places].some(name => EDUCATION.test(name))) continue
      if (!names.size) for (const [id, { name }] of Object.entries(globals.items.registry.items)) names.set(Number(id), name)
      const steps = exchange.steps.filter(s => s !== undefined), all = steps.length === exchange.steps.length
      const kind = steps.map(s => s.action).filter((a, i, list) => list.indexOf(a) === i).join(' and ') || wire.read(exchange.sent).name
      const key = [exchange.sent, ...exchange.received].map(b => b.toString('hex')).join(' ')
      let error = all ? '' : 'no action', after: Case['after']
      if (all) {
        const data = dataOf(steps, exchange.state)
        try {
          const played = play({ state: data, actions: steps }, exchange.answered ? exchange.received.map(b => wire.read(b)) : [], globals)
          if (!wire.write(played.packet).equals(exchange.sent)) error = 'other bytes'
          else if (exchange.answered) {
            if (isDeepStrictEqual(normal(played.after), normal(exchange.after))) after = played.after
            else {
              count(`${kind}: THE STATE AFTER IT DIFFERS (${recording})`)
              if (process.env['DEBUG']) console.log(toJson({ steps, mine: played.after, vanilla: exchange.after }))
            }
          }
        } catch (e) { error = e instanceof Error ? e.message : String(e) }
      }
      let note: string | undefined
      if (error) {
        const reason = excuse(exchange, wire, globals)
        count(`${kind}: ${reason ?? `NOT EXPLAINED (${recording}) ${error.replace(/\d+/g, '#')}`}`)
        if (!reason && process.env['DEBUG']) console.log(`OTHER ${toJson({ steps, requests: exchange.requests, mine: all && error === 'other bytes' ? play({ state: dataOf(steps, exchange.state), actions: steps }, [], globals).packet : '' })}`)
        note = reason ?? 'not explained yet'
      } else same++
      const group = note ? unexplained : after ? whole : unanswered
      if (group.has(key)) continue
      const packets = packetsOf(exchange, wire)
      const forms = formsOf({ name: '', recording, items: {}, packets, ...(!note && { actions: steps, state: dataOf(steps, exchange.state) }), ...(after && { after }) }, wire, globals)
      group.set(key, { exchange, wire, globals, names, recording, forms, ...(note ? { note } : { steps }), ...(after && { after }) })
    }
    const packetNames = new Map(Object.entries(enumOf(findField(schemaOf(version).types['mcpe_packet'], 'name'))).map(([id, name]) => [Number(id), name]))
    for (const [id, n] of unread) for (let i = 0; i < n; i++) count(`${packetNames.get(id) ?? id}: CANNOT BE READ (${recording})`)
    const had = new Set<string>()
    for (const { from, packet, bytes } of alone) {
      const forms = aloneForms(packet)
      if (forms.every(form => had.has(form))) continue
      if (!wire.write(packet).equals(bytes)) { count(`${packet.name}: IS NOT WRITTEN AS IT WAS READ (${recording})`); continue }
      for (const form of forms) had.add(form)
      const hex = wire.write(shorten(packet, globals.items.networkId('shield'))), { name, params } = wire.read(hex)
      const found: Case = { name, recording, alone: true, items: {}, packets: [{ from, name, params, hex: hex.toString('hex') }] }
      single.push({ ...found, items: itemsOf(found, names.size ? names : new Map(Object.entries(globals.items.registry.items).map(([id, { name }]) => [Number(id), name])), globals) })
    }
  }
  let added = 0
  for (const found of single) {
    const forms = formsOf(found, reader, setup(version, found.items, reader).globals)
    if (forms.every(form => had.has(form))) continue
    for (const form of forms) had.add(form)
    kept.push(found)
    added++
  }
  for (const group of [whole, unanswered, unexplained]) {
    for (const key of cover(new Map([...group].map(([k, c]) => [k, c.forms])), had)) {
      const candidate = group.get(key)
      if (!candidate) continue
      const { exchange, wire, globals, names, recording, forms, note, steps, after } = candidate
      for (const form of forms) had.add(form)
      const kind = steps?.map(s => s.action).filter((a, i, all) => all.indexOf(a) === i).join(' and ')
      const window = exchange.state.screen.window?.type
      const found: Case = {
        name: `${kind ?? wire.read(exchange.sent).name}${window ? ` in ${window}` : ''}`,
        recording,
        ...(note && { note }),
        items: {},
        ...(steps && { state: dataOf(steps, exchange.state), actions: steps }),
        packets: packetsOf(exchange, wire),
        ...(after && { after })
      }
      if (steps) found.state = minimal(found, exchange.sent.toString('hex'), exchange.received.map(b => wire.read(b)), wire, globals)
      found.items = itemsOf(found, names, globals)
      kept.push(found)
      added++
    }
  }
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  for (const [file, cases] of Map.groupBy(kept, c => c.alone ? 'packets' : c.actions?.[0]?.action ?? 'other')) {
    const data: CaseFile = { version, cases: cases.toSorted((a, b) => a.name.localeCompare(b.name)) }
    writeFileSync(join(folder, `${file}.json`), toPrettyJson(data) + '\n')
  }
  console.log(`${version}: ${recordings.length} recordings, ${same} packets the same, ${added} cases added, ${kept.length} in all\n${[...differences].map(([what, n]) => `  ${n} ${what}\n`).join('')}`)
}

for (const [version, recordings] of recorded) if (version && (!only || only === version)) importInto(version, recordings)
