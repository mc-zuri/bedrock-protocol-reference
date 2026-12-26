import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { ItemCodec } from '../src/items.ts'
import { readRequests, readResponses, type Request, type Response } from '../src/requests.ts'
import type { Context } from '../src/state.ts'
import { versionInfo } from '../src/version.ts'
import { Wire } from '../src/wire.ts'

const folder = join(import.meta.dirname, 'fixtures')
const { VERSION } = process.env

/** The versions with recorded packets, or the one in the environment variable VERSION. */
export const versions = readdirSync(folder).map(file => file.replace('.json', '')).filter(v => !VERSION || v === VERSION)
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))

interface Recorded { items: Record<string, number>, requests: string[], responses: string[] }

/** What a version needs to read and write packets, with the items that the server has numbered so. */
export function setup (version: string, networkIds: Record<string, number>): { wire: Wire, context: Context } {
  const wire = new Wire(version), info = versionInfo(version)
  const items = new ItemCodec(info)
  items.register(Object.entries(networkIds).map(([name, id]) => ({ name, runtime_id: id })))
  if (items.has('shield')) wire.setShieldId(items.networkId('shield'))
  return { wire, context: { version: info, items } }
}

/** What the vanilla client and server sent on a version. */
export class Fixture {
  readonly wire: Wire
  readonly context: Context
  readonly requests: Buffer[]
  readonly responses: Buffer[]

  constructor (version: string) {
    const data: Recorded = JSON.parse(readFileSync(join(folder, `${version}.json`), 'utf8'))
    const { wire, context } = setup(version, data.items)
    this.wire = wire
    this.context = context
    this.requests = data.requests.map(hex => Buffer.from(hex, 'hex'))
    this.responses = data.responses.map(hex => Buffer.from(hex, 'hex'))
  }

  readRequest (bytes: Buffer): Request[] {
    const packet = this.wire.read(bytes)
    if (packet.name !== 'item_stack_request') throw new Error(`Not a request: ${packet.name}`)
    return readRequests(packet.params, this.context)
  }

  readResponse (bytes: Buffer): Response[] {
    const packet = this.wire.read(bytes)
    if (packet.name !== 'item_stack_response') throw new Error(`Not a response: ${packet.name}`)
    return readResponses(packet.params, this.context.version)
  }
}
