// Makes test/fixtures/<version>.json: the fewest recorded packets that still have every form seen in the recordings.
//   node scripts/fixtures.ts <recordings> <index> [version...]
// <recordings> has <build>/**/*.proxy.bin of bedrock-observer; <index> has <build>.json with the version and, for each
// form of a request, a recording that has it.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { ItemCodec } from '../src/items.ts'
import { readRequests, readResponses, type Request } from '../src/requests.ts'
import { versionInfo } from '../src/version.ts'
import { Wire } from '@bedrock-reference/core'
import { requestForms, responseForms } from './forms.ts'
import { cover, recording } from '@bedrock-reference/testing'

const [recordings, index, ...only] = process.argv.slice(2)
if (!recordings || !index) throw new Error('Give the folder of the recordings and the folder of the index')
const out = resolve(import.meta.dirname, '../test/fixtures')
mkdirSync(out, { recursive: true })

/** The ids of start_game, item_registry, item_stack_request and item_stack_response. */
const READ = new Set([11, 162, 147, 148])

interface Build { /** build */ b: string, /** version */ v: string, shapes: Record<string, { file: string }> }

const builds: Build[] = readdirSync(index).filter(f => /^1\..*\.json$/.test(f)).map(f => JSON.parse(readFileSync(join(index, f), 'utf8')))
for (const version of new Set(builds.map(b => b.v))) {
  if (only.length && !only.includes(version)) continue
  const wire = new Wire(version)
  const context = { version: versionInfo(version), items: new ItemCodec(versionInfo(version)) }
  const requests = new Map<string, string[]>(), responses = new Map<string, string[]>()
  // two builds of one version may number the items differently: the last one is used
  const build = builds.findLast(b => b.v === version)
  if (!build) continue
  const files = new Set(Object.values(build.shapes).map(s => s.file))
  const names = new Map<string, Request[]>()
  for (const file of files) {
    for (const { id, bytes } of recording(join(recordings, file))) {
      if (!READ.has(id)) continue
      const packet = wire.read(bytes), hex = bytes.toString('hex')
      if (packet.name === 'item_stack_request') {
        const read = readRequests(packet.params, context)
        names.set(hex, read)
        requests.set(hex, requestForms(read))
      } else if (packet.name === 'item_stack_response') responses.set(hex, responseForms(readResponses(packet.params, context.version)))
      else if ('itemstates' in packet.params && packet.params.itemstates?.length) {
        context.items.register(packet.params.itemstates)
        wire.setShieldId(context.items.networkId('shield'))
      }
    }
  }
  const chosen = cover(requests)
  const used = new Set(['shield'])
  for (const { actions } of chosen.flatMap(hex => names.get(hex) ?? [])) for (const a of actions) for (const i of 'items' in a ? a.items : 'ingredients' in a ? a.ingredients : []) if ('name' in i) used.add(i.name)
  const fixture = { version, build: build.b, items: Object.fromEntries([...used].sort().map(name => [name, context.items.networkId(name)])), requests: chosen, responses: cover(responses) }
  writeFileSync(join(out, `${version}.json`), JSON.stringify(fixture, null, 1) + '\n')
  console.log(version, build.b, `${files.size} recordings, ${requests.size} requests -> ${chosen.length}, ${responses.size} responses -> ${fixture.responses.length}`)
}
