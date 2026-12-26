// Puts deps/minecraft-data into deps/node-minecraft-data and generates its index: run after cloning, and after
// checking out another minecraft-data to test it.
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, rmdirSync, symlinkSync } from 'node:fs'
import { join, resolve } from 'node:path'

const deps = resolve(import.meta.dirname, '../deps')
const link = join(deps, 'node-minecraft-data/minecraft-data')
if (!existsSync(join(deps, 'minecraft-data/data'))) throw new Error('deps/minecraft-data is missing: run "git submodule update --init"')
if (!existsSync(join(link, 'data'))) {
  if (existsSync(link) && !lstatSync(link).isSymbolicLink()) rmdirSync(link) // the empty folder of its own submodule
  symlinkSync(join(deps, 'minecraft-data'), link, 'junction')
}
execFileSync(process.execPath, ['bin/generate_data.js'], { cwd: join(deps, 'node-minecraft-data'), stdio: 'inherit' })
const commit = execFileSync('git', ['log', '-1', '--format=%h %s'], { cwd: join(deps, 'minecraft-data'), encoding: 'utf8' }).trim()
console.log(`minecraft-data ${commit}`)
