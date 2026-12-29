// How the tools say things.
import { ActionError, MissingItemsError, type CraftPlan, type Item, type Structure, type Vec3 } from '../../src/index.ts'

const round = (n: number): number => Math.round(n * 10) / 10
export const place = ({ x, y, z }: Vec3): string => `${round(x)} ${round(y)} ${round(z)}`
export const cell = ({ x, y, z }: Vec3): Vec3 => ({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) })
export const far = (distance: number): string => `${round(distance)} blocks away`

/** "3 stick", "1 elytra (damage 40, enchanted)" */
export function itemText ({ name, count, nbt }: Item): string {
  const damage = nbt?.value['Damage']?.value, more = [...typeof damage === 'number' && damage ? [`damage ${damage}`] : [], ...nbt?.value['ench'] ? ['enchanted'] : []]
  return `${count} ${name}${more.length ? ` (${more.join(', ')})` : ''}`
}

export const planText = ({ steps, missing, needsTable, count }: CraftPlan): string => [
  `Makes ${count}${needsTable ? ', at a crafting table' : ''}`,
  ...steps.map(({ recipe: { results: [result] }, times }) => `${times} × ${result?.name}${result && result.count > 1 ? ` (${result.count} each)` : ''}`),
  ...missing.length ? [`Missing: ${missing.map(({ name, count: lacks }) => `${lacks} ${name}`).join(', ')}`] : []
].join('\n')

export function structureText (structure: Structure): string {
  const { size: { x, y, z } } = structure
  return [`${x} × ${y} × ${z} blocks (x, y, z). It takes:`, ...structure.materials().map(({ name, count }) => `${count} ${name}`)].join('\n')
}

/** "refused: The player cannot sleep" */
export function errorText (error: unknown): string {
  if (error instanceof MissingItemsError) return `not_possible: ${error.message}`
  return error instanceof ActionError ? `${error.code}: ${error.message}` : `error: ${(error as Error).message}`
}
