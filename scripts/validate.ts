// What a change of minecraft-data fixes and breaks: runs the tests of every version against two of them.
//   npm run validate                                      PrismarineJS:master and deps/minecraft-data
//   npm run validate -- <before> <after> [version...]     each is <owner>:<branch or commit> or <owner>#<pull request> on GitHub,
//                                                         a commit of deps/minecraft-data, or a folder
// The tests are packages/*/test/versions/*.test.ts. Everything that they print goes to out/validate.
import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, existsSync, globSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'
import { VERSIONS } from '../packages/core/src/versions.ts'

const root = resolve(import.meta.dirname, '..')
const own = join(root, 'deps/minecraft-data'), out = join(root, 'out/validate')
const [before = 'PrismarineJS:master', after = own, ...only] = process.argv.slice(2)
const versions = VERSIONS.filter(version => !only.length || only.includes(version))
const tests = globSync('packages/*/test/versions/*.test.ts', { cwd: root })
if (!versions.length || !tests.length) throw new Error('No such versions, or no tests')

/** The folder of a minecraft-data; one of GitHub is downloaded once for each commit. */
function dataOf (source: string): string {
  if (existsSync(join(source, 'data/dataPaths.json'))) return resolve(source)
  const [, owner, kind, ref = ''] = /^([\w-]{2,})([:#])([\w./-]+)$/.exec(source) ?? []
  // what is downloaded goes into a repository of its own
  const cache = join(out, 'repo.git'), cwd = owner ? cache : own
  const git = (...args: string[]) => execFileSync('git', args, { cwd, maxBuffer: 2 ** 30 })
  if (owner) {
    if (!existsSync(cache)) execFileSync('git', ['init', '--quiet', '--bare', cache])
    git('fetch', '--quiet', '--depth=1', `https://github.com/${owner}/minecraft-data.git`, kind === '#' ? `refs/pull/${ref}/head` : ref)
  }
  const commit = git('rev-parse', '--verify', '--end-of-options', `${owner ? 'FETCH_HEAD' : source}^{commit}`).toString().trim(), folder = join(out, 'data', commit)
  if (!existsSync(folder)) {
    const unfinished = `${folder}.part`
    rmSync(unfinished, { recursive: true, force: true })
    mkdirSync(unfinished, { recursive: true })
    execFileSync('tar', ['-x'], { cwd: unfinished, input: git('archive', commit, 'data/bedrock', 'data/dataPaths.json') })
    renameSync(unfinished, folder)
  }
  console.log(`${source} is ${git('log', '-1', '--format=%h %s', commit).toString().trim()}`)
  return folder
}

interface Result { passed: Set<string>, failed: Set<string> }

function run (side: string, data: string, version: string): Promise<Result> {
  const log = join(out, side, `${version}.txt`)
  const args = ['--import', './scripts/use-data.ts', '--test', '--test-isolation=none', '--test-reporter=tap', `--test-reporter-destination=${log}`,
    '--test-reporter=./scripts/results.ts', '--test-reporter-destination=stdout', ...tests]
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, args, { cwd: root, env: { ...process.env, DATA: data, VERSION: version }, stdio: ['ignore', 'pipe', 'pipe'] })
    let text = '', errors = ''
    child.stdout.on('data', chunk => { text += chunk })
    child.stderr.on('data', chunk => { errors += chunk })
    child.on('error', fail)
    child.on('close', () => {
      appendFileSync(log, errors)
      const result: Result = { passed: new Set(), failed: new Set() }
      for (const line of text.split('\n').filter(line => line.startsWith('{'))) {
        const { passed, name } = JSON.parse(line) as { passed: boolean, name: string }
        result[passed ? 'passed' : 'failed'].add(name)
      }
      if (!result.passed.size && !result.failed.size) result.failed.add(`no test ran: see out/validate/${side}/${version}.txt`)
      done(result)
    })
  })
}

const sides = [['before', dataOf(before)], ['after', dataOf(after)]] as const
for (const [side] of sides) mkdirSync(join(out, side), { recursive: true })
const results = new Map<string, Result>()
const queue = versions.flatMap(version => sides.map(([side, data]) => ({ version, side, data })))
await Promise.all(Array.from({ length: Math.max(1, Math.floor(availableParallelism() / 2)) }, async () => {
  for (let job = queue.shift(); job; job = queue.shift()) results.set(`${job.side} ${job.version}`, await run(job.side, job.data, job.version))
}))

const none: Result = { passed: new Set(), failed: new Set() }
let broken = 0
const example = (names: string[]) => names.length ? `${names.length}  ${names[0]?.slice(0, 70)}` : ''
console.log(`\n${'version'.padEnd(10)}${'before'.padEnd(14)}${'after'.padEnd(14)}`)
for (const version of versions) {
  const [was, is] = [results.get(`before ${version}`) ?? none, results.get(`after ${version}`) ?? none]
  // a test that does not run any more is broken, not fixed
  const fixed = [...was.failed].filter(name => is.passed.has(name))
  const breaks = [...[...is.failed].filter(name => !was.failed.has(name)), ...[...was.passed].filter(name => !is.passed.has(name) && !is.failed.has(name))]
  broken += breaks.length
  const wrong = ({ failed }: Result) => (failed.size ? `${failed.size} wrong` : 'ok').padEnd(14)
  console.log(`${version.padEnd(10)}${wrong(was)}${wrong(is)}${fixed.length ? `fixes ${example(fixed)}` : ''}${breaks.length ? `  BREAKS ${example(breaks)}` : ''}`)
}
console.log(broken ? `\nThe change breaks ${broken} tests` : '\nThe change breaks nothing')
process.exitCode = broken ? 1 : 0
