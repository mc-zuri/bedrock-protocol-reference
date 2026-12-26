import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { ItemCodec } from '../src/items.ts'
import { RequestCodec, type Request, type Response } from '../src/requests.ts'
import { versionInfo } from '../src/version.ts'
import { Wire } from '../src/wire.ts'

const folder = join(import.meta.dirname, 'fixtures')
const { VERSION } = process.env

/** The versions with recorded packets, or the one in the environment variable VERSION. */
export const versions = readdirSync(folder).map(file => file.replace('.json', '')).filter(v => !VERSION || v === VERSION)
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))

/** What the vanilla client and server sent on a version. */
export class Fixture {
  readonly wire: Wire
  readonly items: ItemCodec
  readonly codec: RequestCodec
  readonly requests: Buffer[]
  readonly responses: Buffer[]

  constructor (version: string) {
    const data = JSON.parse(readFileSync(join(folder, `${version}.json`), 'utf8'))
    this.wire = new Wire(version)
    this.items = new ItemCodec(versionInfo(version))
    this.items.register(Object.entries<number>(data.items).map(([name, id]) => ({ name, runtime_id: id })))
    this.wire.setShieldId(this.items.networkId('shield'))
    this.codec = new RequestCodec(this.items)
    this.requests = data.requests.map((hex: string) => Buffer.from(hex, 'hex'))
    this.responses = data.responses.map((hex: string) => Buffer.from(hex, 'hex'))
  }

  readRequest (bytes: Buffer): Request[] { return this.codec.read(this.wire.read(bytes).params) }
  readResponse (bytes: Buffer): Response[] { return this.codec.readResponses(this.wire.read(bytes).params) }
}
