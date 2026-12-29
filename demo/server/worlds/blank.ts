// Packets with nothing in them, by the schema of the version: the internal server fills in what it knows.
import minecraftData, { type Json } from 'minecraft-data'

const NUMBER = /^(l?[iuf](8|16|32)|varint|zigzag32)$/, BIG = /^(l?[iu]64|varint64|zigzag64|varint128)$/
type Fields = Record<string, unknown>

export function blankPackets (version: string): (name: string, filled?: Fields) => Fields {
  const types = minecraftData(`bedrock_${version}`)?.protocol?.types
  if (!types) throw new Error(`minecraft-data has no packets of ${version}`)

  function blank (type: Json, around: Fields, filled: Fields = {}): unknown {
    if (typeof type === 'string') {
      if (type === 'bool') return false
      if (type === 'nbt' || type === 'lnbt') return { type: 'compound', name: '', value: {} }
      if (type === 'uuid') return '00000000-0000-0000-0000-000000000000'
      if (type === 'void') return undefined
      if (NUMBER.test(type)) return 0
      if (BIG.test(type)) return 0n
      const known = types![type]
      if (known === undefined || known === 'native') throw new Error(`No blank value for ${type}`)
      return blank(known, around, filled)
    }
    const [kind, options] = type as [string, Json]
    if (kind === 'container') return container(options as Json[], filled)
    if (kind === 'array') return []
    if (kind === 'option') return undefined
    if (kind === 'pstring') return ''
    if (kind === 'buffer') return Buffer.alloc(0)
    if (kind === 'bitflags') return {}
    const { mappings, compareTo, fields, default: other } = options as { mappings?: Record<string, Json>, compareTo?: string, fields?: Record<string, Json>, default?: Json }
    if (kind === 'mapper') return Object.values(mappings ?? {})[0]
    if (kind === 'switch') return blank(fields?.[String(around[compareTo ?? ''])] ?? other ?? 'void', around)
    if (types![kind] !== undefined && types![kind] !== 'native') return blank(types![kind], around)
    throw new Error(`No blank value for ${kind}`)
  }

  function container (fields: Json[], filled: Fields): Fields {
    const made: Fields = {}
    for (const { name, type } of fields as Array<{ name?: string, type: Json }>) {
      if (name === undefined) Object.assign(made, blank(type, made))
      else made[name] = name in filled ? filled[name] : blank(type, made)
    }
    return made
  }

  return (name, filled = {}) => blank(types[`packet_${name}`] ?? null, {}, filled) as Fields
}
