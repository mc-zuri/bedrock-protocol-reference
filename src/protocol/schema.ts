// How minecraft-data describes the packets of a version (protocol.json).
import minecraftData, { type Json } from 'minecraft-data'

export type { Json }
export interface Schema { /** the network version */ protocol: number, types: Record<string, Json> }

export function schemaOf (version: string): Schema {
  const data = minecraftData(`bedrock_${version}`)
  if (!data?.protocol) throw new Error(`minecraft-data has no Bedrock ${version}`)
  return { protocol: data.version.version, types: data.protocol.types }
}

export const isObject = (json: Json | undefined): json is Record<string, Json> => typeof json === 'object' && json !== null && !Array.isArray(json)

/** The names of a mapper by their number. */
export function enumOf (type: Json | undefined): Record<string, string> {
  const mappings = Array.isArray(type) && isObject(type[1]) ? type[1]['mappings'] : undefined
  if (!isObject(mappings)) throw new Error(`Not a mapper: ${JSON.stringify(type)}`)
  return Object.fromEntries(Object.entries(mappings).map(([number, name]) => [number, String(name as string | number)]))
}

/** Whether a type has another one in it, at any depth. */
export const uses = (type: Json | undefined, name: string): boolean =>
  type === name || (typeof type === 'object' && type !== null && Object.values(type).some(value => uses(value, name)))

/** The type of the first field with a name, at any depth. */
export function findField (type: Json | undefined, name: string): Json | undefined {
  if (typeof type !== 'object' || type === null) return undefined
  if (isObject(type) && type['name'] === name) return type['type']
  for (const value of Object.values(type)) {
    const found = findField(value, name)
    if (found) return found
  }
  return undefined
}
