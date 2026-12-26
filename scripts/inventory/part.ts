// The part of a long packet that has each of its forms once.
import type { AnyPacket } from '../../src/protocol/wire.ts'

type Entry = Record<string, unknown>
const isEntry = (value: unknown): value is Entry => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Which types a value has in it, such as "shapeless" and "item_tag". */
const typesIn = (value: unknown): string[] => Array.isArray(value)
  ? value.flatMap(typesIn)
  : isEntry(value) ? Object.entries(value).flatMap(([key, v]) => key === 'type' && typeof v === 'string' ? [v] : typesIn(v)) : []

/** A creative item that is written in another way than all others. */
const isShield = (entry: unknown, id: number) => isEntry(entry) && isEntry(entry['item']) && entry['item']['network_id'] === id

/** The entries that have a type which none before them has, a shield, and the last one: ids are the largest there. */
function partOf (list: unknown[], shield: number): unknown[] {
  const seen = new Set<string>()
  return list.filter((entry, i) => {
    const types = [typesIn(entry)[0] ?? 'any', ...typesIn(entry)].filter(type => !seen.has(type))
    for (const type of types) seen.add(type)
    return types.length > 0 || i === list.length - 1 || isShield(entry, shield)
  })
}

export function shorten ({ name, params }: AnyPacket, shield: number): AnyPacket {
  if (name !== 'crafting_data' && name !== 'creative_content') return { name, params } as AnyPacket
  return { name, params: Object.fromEntries(Object.entries(params).map(([key, value]) => [key, Array.isArray(value) ? partOf(value, shield) : value])) } as unknown as AnyPacket
}

export const aloneForms = ({ name, params }: AnyPacket): string[] => [`alone ${name}`, ...(name === 'crafting_data' ? typesIn(params).map(type => `alone ${name} ${type}`) : [])]
