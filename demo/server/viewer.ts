// The checkout of bedrock-viewer, whose prismarine-viewer draws the world: it stays outside of this repository.
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

const checkout = process.env['BEDROCK_VIEWER'] ?? join(import.meta.dirname, '../.viewer')
export const VIEWER = resolve(checkout, 'packages/prismarine-viewer')
const PUBLIC = join(VIEWER, 'public')
/** What the viewer loads from beside the page. */
const ASSETS = /^\/(worker\.js|worldBounds\.json|(textures|blocksStates|entities|mc-data)\/.+)$/

/** What is missing, for who starts the demo. */
export function viewerProblem (): string | undefined {
  const missing = ['worker.js', 'worldBounds.json', 'textures', 'blocksStates', 'entities', 'mc-data'].find(name => !existsSync(join(PUBLIC, name)))
  return missing && `No ${missing} in ${PUBLIC}: run "npm run demo:setup", or set BEDROCK_VIEWER to a built checkout of bedrock-viewer`
}

/** The file of an asset; undefined for all else, and for a path that goes up. */
export function assetFile (path: string): string | undefined {
  if (!ASSETS.test(path) || path.includes('..')) return undefined
  const file = join(PUBLIC, path)
  return existsSync(file) ? file : undefined
}
