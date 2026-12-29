// Worlds that the proxy has saved: a folder with world.json, and one file for each column.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gunzip, gzip } from 'node:zlib'
import { isBedrockVersion } from '../../../src/index.ts'
import type { Vec } from '../../shared/messages.ts'

const zip = promisify(gzip), unzip = promisify(gunzip)
export const WORLDS = join(import.meta.dirname, '../../worlds')
/** It names a folder. */
const NAME = /^[\p{L}\p{N}_](?:[\p{L}\p{N}_ .-]{0,38}[\p{L}\p{N}_-])?$/u

export interface WorldInfo {
  /** The blocks are those of one version. */
  version: string
  /** Where the player was last: its feet. */
  at?: Vec & { dimension: number, yaw: number }
}

export class SavedWorld {
  readonly info: WorldInfo
  private readonly folder: string

  private constructor (folder: string, info: WorldInfo) {
    this.folder = folder
    this.info = info
  }

  static open (name: string, folder = WORLDS): SavedWorld {
    const at = placeOf(name, folder), info = infoOf(at)
    if (!info) throw new Error(`There is no saved world ${name}`)
    return new SavedWorld(at, info)
  }

  /** Goes on with the world when it is there. */
  static forSaving (name: string, version: string, folder = WORLDS): SavedWorld {
    const at = placeOf(name, folder), info = infoOf(at)
    if (!info && existsSync(at)) throw new Error(`The folder of ${name} is not a saved world`)
    if (info && info.version !== version) throw new Error(`The world ${name} is of ${info.version}: save ${version} under another name`)
    mkdirSync(at, { recursive: true })
    const world = new SavedWorld(at, info ?? { version })
    world.saveInfo()
    return world
  }

  saveInfo (): void { writeFileSync(join(this.folder, 'world.json'), JSON.stringify(this.info)) }

  /** What was there stays whole when this is interrupted. */
  async save (dimension: number, x: number, z: number, json: string): Promise<void> {
    const file = this.file(dimension, x, z)
    mkdirSync(join(this.folder, String(dimension)), { recursive: true })
    await writeFile(`${file}.new`, await zip(json))
    await rename(`${file}.new`, file)
  }

  async load (dimension: number, x: number, z: number): Promise<string | undefined> {
    const file = this.file(dimension, x, z)
    return existsSync(file) ? String(await unzip(await readFile(file))) : undefined
  }

  private file (dimension: number, x: number, z: number): string { return join(this.folder, String(dimension), `${x}.${z}.json.gz`) }
}

function placeOf (name: string, folder: string): string {
  if (!NAME.test(name)) throw new Error('The name of a world has at most 40 letters, numbers, spaces, dots, - and _, and begins with a letter or a number')
  return join(folder, name)
}

function infoOf (folder: string): WorldInfo | undefined {
  try {
    const info = JSON.parse(readFileSync(join(folder, 'world.json'), 'utf8')) as WorldInfo
    return isBedrockVersion(info.version) ? info : undefined
  } catch { return undefined }
}

/** Those that have a place to begin. */
export function savedWorlds (folder = WORLDS): Array<{ name: string, version: string }> {
  if (!existsSync(folder)) return []
  return readdirSync(folder).flatMap(name => {
    const info = infoOf(join(folder, name))
    return info?.at ? [{ name, version: info.version }] : []
  })
}
