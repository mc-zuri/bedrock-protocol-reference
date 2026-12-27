// Writes docs/*/versions.md: what changes from version to version, read from minecraft-data's schemas.
//   npm run docs              -- --check only says whether they are up to date
// docs/<topic>/config.ts says which packets a topic is about.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { isObject, schemaOf, type Json } from '../src/protocol/schema.ts'
import { VERSIONS } from '../src/protocol/versions.ts'

export interface DocsConfig {
  packets: string[]
  /** Types that the packets name and that need no table. */
  skip?: string[]
  /** What the code does in a version, by what it is about. */
  facts?: (version: string) => Record<string, string>
  /** Other files, by their name. */
  files?: () => Record<string, string>
}

const topics = resolve(import.meta.dirname, '../docs')
const check = process.argv.includes('--check')

/** Every field of a type by its path, with its type; a named type is one of its own. */
interface Fields { fields: Map<string, string>, names: Map<string, Record<string, string>>, uses: Set<string> }

const textOf = (value: Json | undefined): string => typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : JSON.stringify(value)

function fieldsOf (type: Json, types: Record<string, Json>): Fields {
  const found: Fields = { fields: new Map(), names: new Map(), uses: new Set() }
  const at = (path: string, name: string) => path ? `${path}.${name}` : name
  const short = (t: Json): string => typeof t === 'string' ? t : Array.isArray(t) ? textOf(t[0]) : '?'
  const read = (t: Json | undefined, path: string): void => {
    if (typeof t === 'string') {
      if (types[t] !== undefined && types[t] !== 'native' && /^[A-Z]/.test(t)) found.uses.add(t)
      if (t !== 'void') found.fields.set(path, t)
      return
    }
    if (!Array.isArray(t)) return
    const [kind, options] = t
    if (kind === 'container' && Array.isArray(options)) {
      for (const field of options) if (isObject(field)) read(field['type'], typeof field['name'] === 'string' ? at(path, field['name']) : path)
    } else if (kind === 'switch' && isObject(options)) {
      const cases = isObject(options['fields']) ? Object.entries(options['fields']) : []
      const all = options['default'] === undefined ? cases : [...cases, ['other', options['default']] as const]
      for (const [name, value] of all) read(value, `${path}${path ? ' ' : ''}(${textOf(options['compareTo']).replace(/^(\.\.\/)+/, '')} ${name})`)
    } else if (kind === 'array' && isObject(options)) {
      found.fields.set(`${path}[]`, `list, its length is ${options['countType'] !== undefined ? short(options['countType']) : textOf(options['count'])}`)
      read(options['type'], `${path}[]`)
    } else if (kind === 'option') {
      found.fields.set(`${path}?`, 'optional')
      read(options, `${path}?`)
    } else if (kind === 'mapper' && isObject(options)) {
      found.fields.set(path, `${short(options['type'] ?? '?')}, a name`)
      if (isObject(options['mappings'])) found.names.set(path, Object.fromEntries(Object.entries(options['mappings']).map(([number, name]) => [textOf(name), number])))
    } else if (kind === 'bitflags' && isObject(options)) {
      found.fields.set(path, `${short(options['type'] ?? '?')}, flags`)
      if (Array.isArray(options['flags'])) found.names.set(path, Object.fromEntries(options['flags'].map((name, bit) => [textOf(name), String(bit)])))
    } else if (kind === 'encapsulated' && isObject(options)) {
      found.fields.set(path, `its length in bytes (${short(options['lengthType'] ?? '?')}), then`)
      read(options['type'], `${path} `)
    } else found.fields.set(path, isObject(options) && options['countType'] !== undefined ? `${textOf(kind)}, its length is ${short(options['countType'])}` : textOf(kind))
  }
  read(type, '')
  return found
}

const code = (text: string) => `\`${text.trim() || 'the value'}\``
const list = (names: string[]) => names.length > 12 ? `${names.slice(0, 12).map(code).join(', ')} and ${names.length - 12} more` : names.map(code).join(', ')

/** Paths that differ only in their first case, and have the same text, as one: "(type a, b).count". */
function grouped (rows: Array<[path: string, text: string]>): Array<[path: string, text: string]> {
  const CASE = /\(([^ ()]+) ([^()]+)\)/
  return [...Map.groupBy(rows, ([path, text]) => `${path.replace(CASE, '($1 *)')} ${text}`).values()].flatMap(group => {
    const [first] = group
    if (!first) return []
    return [[first[0].replace(CASE, (_all, field: string) => `(${field} ${group.map(([path]) => CASE.exec(path)?.[2]).join(', ')})`), first[1]] as [string, string]]
  })
}

function changes (was: Fields, is: Fields): string[] {
  const out: string[] = []
  const added = grouped([...is.fields].filter(([path]) => !was.fields.has(path)))
  const removed = grouped([...was.fields].filter(([path]) => !is.fields.has(path)).map(([path]) => [path, '']))
  const other = grouped([...is.fields].flatMap(([path, type]) => { const before = was.fields.get(path); return before !== undefined && before !== type ? [[path, `${before} → ${type}`] as [string, string]] : [] }))
  if (added.length) out.push(`new: ${added.slice(0, 14).map(([path, type]) => `${code(path)} ${type}`).join('; ')}${added.length > 14 ? ` and ${added.length - 14} more` : ''}`)
  if (removed.length) out.push(`gone: ${list(removed.map(([path]) => path))}`)
  for (const [path, text] of other) out.push(`${code(path)}: ${text}`)
  for (const [path, names] of is.names) {
    const before = was.names.get(path)
    if (!before) continue
    const more = Object.keys(names).filter(n => !(n in before)), less = Object.keys(before).filter(n => !(n in names)), moved = Object.keys(names).filter(n => n in before && before[n] !== names[n])
    if (more.length) out.push(`${code(path)} can also be ${list(more)}`)
    if (less.length) out.push(`${code(path)} can no longer be ${list(less)}`)
    if (moved.length) out.push(`${code(path)} has other numbers for ${moved.length > 3 ? `${moved.length} names` : moved.map(n => `${code(n)} (${before[n]} → ${names[n]})`).join(', ')}`)
  }
  // of the fields only: the order of the cases says nothing
  const order = (f: Fields, other: Fields) => [...f.fields.keys()].filter(path => !path.includes('(') && other.fields.has(path)).join()
  if (order(was, is) !== order(is, was)) out.push('the fields have another order')
  return out
}

/** "1.16.201 to 1.17.0" for versions that follow each other. */
const range = (from: string, to: string | undefined) => !to ? `${from} and later` : from === to ? from : `${from} to ${to}`

function factsTable (facts: NonNullable<DocsConfig['facts']>): string[] {
  const all = VERSIONS.map(version => ({ version, facts: facts(version) }))
  return Object.keys(all[0]?.facts ?? {}).flatMap(topic => {
    const runs: Array<{ from: string, to: string, text: string }> = []
    for (const { version, facts: said } of all) {
      const last = runs.at(-1), text = said[topic] ?? ''
      if (last?.text === text) last.to = version
      else runs.push({ from: version, to: version, text })
    }
    return runs.map(({ from, to, text }, i) => `| ${i ? '' : topic} | ${range(from, i === runs.length - 1 ? undefined : to)} | ${text} |`)
  })
}

function versionsPage ({ packets, skip = [], facts }: DocsConfig): string {
  const names = packets.map(name => `packet_${name}`), seen = new Set(names), tables: string[] = [], same: string[] = []
  for (const name of names) {
    const rows: string[] = []
    let last: Fields | undefined
    for (const version of VERSIONS) {
      const { types } = schemaOf(version), type = types[name]
      if (type === undefined || type === 'native') {
        if (last) rows.push(`| ${version} | gone |`)
        last = undefined
        continue
      }
      const fields = fieldsOf(type, types)
      for (const used of fields.uses) if (!seen.has(used) && !skip.includes(used)) { seen.add(used); names.push(used) }
      const said = last ? changes(last, fields) : version === VERSIONS[0] ? [] : ['new']
      if (said.length) rows.push(`| ${version} | ${said.join('<br>').replaceAll('|', '\\|')} |`)
      last = fields
    }
    const title = name.startsWith('packet_') ? `Packet ${name.slice(7)}` : name
    if (rows.length) tables.push(`### ${title}\n\n| From | What changes |\n| --- | --- |\n${rows.join('\n')}\n`)
    else same.push(title)
  }
  return `# What differs between the versions

Made by \`npm run docs\` from the schemas in \`deps/minecraft-data\`: do not edit it. It covers ${VERSIONS.length} versions, ${VERSIONS[0]} to ${VERSIONS.at(-1)}.
${facts ? `\n## What the code does\n\n| | Versions | |\n| --- | --- | --- |\n${factsTable(facts).join('\n')}\n` : ''}
## Packets and types

Each table has the versions that change something; the ones between them are like the one before. \`a[]\` is every element of
the list \`a\`, \`(type x)\` is there only when \`type\` is \`x\`, and \`?\` may be missing. Some changes are of the wire, and some only
of the names that minecraft-data uses.

${tables.join('\n')}
Without a change since ${VERSIONS[0]}, or since they are there: ${same.join(', ') || 'none'}.
`
}

let old = 0
for (const name of readdirSync(topics)) {
  const docs = join(topics, name)
  if (!existsSync(join(docs, 'config.ts'))) continue
  const { config }: { config: DocsConfig } = await import(new URL(`../docs/${name}/config.ts`, import.meta.url).href)
  for (const [file, text] of Object.entries({ 'versions.md': versionsPage(config), ...config.files?.() })) {
    const path = join(docs, file)
    if (existsSync(path) && readFileSync(path, 'utf8').replaceAll('\r\n', '\n') === text) continue
    old++
    if (!check) writeFileSync(path, text)
    console.log(`${check ? 'out of date' : 'written'}: docs/${name}/${file}`)
  }
}
if (check && old) process.exitCode = 1
