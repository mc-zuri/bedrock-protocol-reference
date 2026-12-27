// Where the recordings and the blobs are. BEDROCK_OBSERVER_DATA is another place than the observer's own.
import { existsSync, globSync, readFileSync } from 'node:fs'
import os from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'

export const DATA = process.env['BEDROCK_OBSERVER_DATA'] ?? join(os.homedir(), 'AppData', 'Local', 'bedrock-observer')
/** What `npm run observer:blobs` has gathered. */
export const GATHERED = resolve(import.meta.dirname, '../../../out/blobs')

export interface Session {
  file: string
  build: string
  /** Without the "~retry2" of a rerun. */
  scenario: string
}

/** The whole sessions: recordings/<n>/<scenario>/<build>-<scenario>.proxy.bin. */
export const sessions = (): Session[] => globSync('recordings/*/*/*.proxy.bin', { cwd: DATA }).sort().map(path => ({
  file: join(DATA, path),
  build: basename(path).split('-')[0]!,
  scenario: basename(dirname(path)).split('~')[0]!
}))

/** A blob by its hash. The client keeps them between sessions, so a recording can name one that only an earlier recording has. */
export function readBlob (hash: string, version: string): Buffer | undefined {
  const file = [join(DATA, 'blobs'), GATHERED, join(DATA, 'blobs', 'substitutes', version)].map(folder => join(folder, `${hash}.bin`)).find(path => existsSync(path))
  return file === undefined ? undefined : readFileSync(file)
}
