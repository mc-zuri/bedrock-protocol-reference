// Makes a process read another minecraft-data than deps/minecraft-data, which stays as it is:
//   DATA=<folder with data/bedrock> node --import ./scripts/use-data.ts …
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const { DATA } = process.env
if (!DATA) throw new Error('Set DATA to the folder of a minecraft-data')
const deps = resolve(import.meta.dirname, '../deps')
const index = join(realpathSync(join(deps, 'node-minecraft-data')), 'data.js')
const own = [join(deps, 'minecraft-data/data/bedrock') + sep, join(deps, 'node-minecraft-data/minecraft-data/data/bedrock') + sep]
const paths: Record<string, Record<string, string>> = JSON.parse(readFileSync(join(DATA, 'data/dataPaths.json'), 'utf8')).bedrock

/** node-minecraft-data's index of the files, for the other data. */
const files = Object.entries(paths).map(([version, kinds]) => `${JSON.stringify(version)}: {${Object.entries(kinds).flatMap(([kind, folder]) => {
  const file = join(DATA, 'data', folder, `${kind}.json`)
  return existsSync(file) ? [`get ${kind} () { return require(${JSON.stringify(file)}) }`] : []
}).join(',')}}`).join(',')

registerHooks({
  resolve (specifier, context, next) {
    const found = next(specifier, context)
    if (!found.url.startsWith('file:')) return found
    const path = fileURLToPath(found.url), root = own.find(folder => path.startsWith(folder))
    if (!root) return found
    const other = join(DATA, 'data/bedrock', path.slice(root.length))
    if (!existsSync(other)) throw new Error(`${DATA} has no ${path.slice(root.length)}`)
    return { ...found, url: pathToFileURL(other).href }
  },
  load (url, context, next) {
    const loaded = next(url, context)
    if (!url.startsWith('file:') || fileURLToPath(url) !== index) return loaded
    return { ...loaded, source: `${readFileSync(index, 'utf8')}\nmodule.exports.bedrock = {${files}}\n` }
  }
})
