// Makes test/fixtures/handled: for each packet that has a handler some real ones of a server, from recordings of bedrock-observer.
//   node scripts/handled/import.ts <recordings> 1.26.60 1.26.70
// Names and ids of players and worlds are replaced: one that is left ends it with an error.
import { globSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { schemaOf } from '../../src/protocol/schema.ts'
import { Wire, type AnyPacket } from '../../src/protocol/wire.ts'
import { handlers } from '../../src/state/handlers/index.ts'
import { cover } from '../../test/support/cover.ts'
import { toPrettyJson } from '../../test/support/json.ts'
import { recording } from '../../test/support/recording.ts'
import { formsOf, readable } from '../../test/support/world-case.ts'

const [folder = '', ...versions] = process.argv.slice(2), FIXTURES = join(import.meta.dirname, '../../test/fixtures/handled')
/** So many of a packet are looked at, and so many stay. */
const LOOKS = 300, STAY = 4
/** The most bytes of one, but for those that are always longer. */
const SMALL = 700, MOST = 6000

/** Fields that say who it was, and what they become. */
const WHO: Record<string, string> = {
  username: 'Steve', gamertag: 'Steve', source_name: 'Steve', sender_name: 'Steve', player_name: 'Steve', third_party_name: 'Steve', xuid: '1', xbox_user_id: '1', platform_chat_id: '', platform_online_id: '',
  device_id: 'device', uuid: '00000000-0000-4000-8000-000000000001', world_name: 'world', level_id: 'world', multiplayer_correlation_id: 'c', server_id: '', world_id: '', scenario_id: '', owner_id: '', world_owner_id: ''
}

for (const version of versions) {
  const wire = new Wire(version), forms = new Map<string, Map<string, string[]>>(), looked = new Map<string, number>(), who = new Map<string, string>()
  const scrub = (value: unknown, key = ''): unknown => {
    if (typeof value === 'string') {
      const other = WHO[key]
      if (other === undefined) return value
      if (value.length > 3 && value !== other) who.set(value, other)
      return value && other
    }
    if (Array.isArray(value)) return value.map(one => scrub(one, key))
    if (typeof value !== 'object' || value === null || Buffer.isBuffer(value)) return value
    return Object.fromEntries(Object.entries(value).map(([name, one]) => [name, scrub(one, name)]))
  }
  /** A name can be in other texts too, such as the tag over a player. */
  const without = (value: unknown): unknown => {
    if (typeof value === 'string') return [...who].reduce((text, [one, other]) => text.replaceAll(one, other), value)
    if (Array.isArray(value)) return value.map(without)
    if (typeof value !== 'object' || value === null || Buffer.isBuffer(value)) return value
    return Object.fromEntries(Object.entries(value).map(([name, one]) => [name, without(one)]))
  }
  for (const file of globSync(`**/${version}.*.proxy.bin`, { cwd: folder })) for (const { serverbound, bytes } of recording(join(folder, file))) {
    if (serverbound || bytes.length > MOST) continue
    let packet: AnyPacket
    try { packet = wire.read(bytes) } catch { continue }
    const { name } = packet, count = looked.get(name) ?? 0, known = forms.get(name) ?? new Map<string, string[]>()
    if (!(name in handlers) || count >= LOOKS || (bytes.length > SMALL && known.size)) continue
    const params = scrub(packet.params), hex = wire.write({ name, params } as AnyPacket).toString('hex')
    looked.set(name, count + 1)
    known.set(hex, formsOf(params, name))
    forms.set(name, known)
  }
  const last = (name: string, hex: string) => { const params = without(wire.read(Buffer.from(hex, 'hex')).params); return { name, params: readable(params), hex: wire.write({ name, params } as AnyPacket).toString('hex') } }
  const packets = [...forms].sort(([a], [b]) => a.localeCompare(b)).flatMap(([name, known]) => cover(known).slice(0, STAY).map(hex => last(name, hex)))
  const text = toPrettyJson({ version, packets }), said = packets.map(({ hex }) => Buffer.from(hex, 'hex').toString('latin1')).join('\n')
  for (const one of who.keys()) if (text.includes(one) || said.includes(one)) throw new Error(`A packet still says who it was: ${packets.find(({ hex }) => Buffer.from(hex, 'hex').includes(one))?.name}`)
  mkdirSync(FIXTURES, { recursive: true })
  writeFileSync(join(FIXTURES, `${version}.json`), `${text}\n`)
  console.log(version, `${packets.length} packets of ${forms.size} kinds; none of:`, Object.keys(handlers).filter(name => !forms.has(name) && schemaOf(version).types[`packet_${name}`] !== undefined).join(' '))
}
