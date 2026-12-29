// A behavior pack for the world of a test: forms from a script, and what an NPC says.
import { cpSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const NAME = 'reference', HEADER = '0d3c1c3e-3b0f-4d0b-9a53-6f6d3a7f1e01', MODULE = '0d3c1c3e-3b0f-4d0b-9a53-6f6d3a7f1e02'
/** The modules of scripts, from the first server that has them; before that a pack has none. */
const MODULES: Array<[from: string, server: string, ui: string]> = [['1.20.80', '1.10.0', '1.1.0'], ['1.21.42', '1.15.0', '1.3.0'], ['1.21.90', '2.0.0', '2.0.0']]
const since = (build: string, first: string): boolean => build.localeCompare(first, 'en', { numeric: true }) >= 0

/** Whether scripts of this server can show forms. */
export const hasForms = (build: string): boolean => since(build, MODULES[0]![0])

/** Puts the pack into the folder of a world that is still to be made. */
export function addPack (world: string, build: string): void {
  const modules = MODULES.findLast(([from]) => since(build, from)), folder = join(world, 'behavior_packs', NAME), version = [1, 0, 0]
  mkdirSync(folder, { recursive: true })
  cpSync(join(import.meta.dirname, 'pack', 'dialogue'), join(folder, 'dialogue'), { recursive: true })
  if (modules) cpSync(join(import.meta.dirname, 'pack', 'scripts'), join(folder, 'scripts'), { recursive: true })
  const json = (file: string, value: object) => { writeFileSync(file, JSON.stringify(value, null, 2)) }
  json(join(folder, 'manifest.json'), {
    format_version: 2,
    header: { name: NAME, description: 'Forms and dialogues for tests', uuid: HEADER, version, min_engine_version: modules ? [1, 20, 80] : [1, 17, 10] },
    modules: [modules ? { type: 'script', language: 'javascript', entry: 'scripts/main.js', uuid: MODULE, version } : { type: 'data', uuid: MODULE, version }],
    ...(modules && { dependencies: [{ module_name: '@minecraft/server', version: modules[1] }, { module_name: '@minecraft/server-ui', version: modules[2] }] })
  })
  json(join(world, 'world_behavior_packs.json'), [{ pack_id: HEADER, version }])
}
