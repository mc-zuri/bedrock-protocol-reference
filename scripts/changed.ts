// Fast tests, on the latest two versions only. npm run test:changed: those of what has changed since the last commit. npm run test:fast: all but the slow ones.
// The tests of a changed file are its own, those that import it, and those of the files that do.
import { execFileSync, spawnSync } from 'node:child_process'
import { globSync, readFileSync } from 'node:fs'
import { dirname, join, posix, resolve } from 'node:path'
import { VERSIONS } from '../src/protocol/versions.ts'

/** Players walk and build for minutes in them: they run when their own area has changed, and with npm test. */
const SLOW = /^src\/(client\/(planner|walking|doorways)|build\/(crew|builder)|physics\/entities)\.test\.ts$/

const all = process.argv.includes('--all'), root = resolve(import.meta.dirname, '..'), slashed = (path: string) => path.replaceAll('\\', '/')
const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean)
const changed = new Set([...git('diff', '--name-only', '--relative', 'HEAD'), ...git('ls-files', '--others', '--exclude-standard')])
const files = globSync(['src/**/*.ts', 'test/support/**/*.ts', 'test/versions/*.ts', 'scripts/**/*.ts'], { cwd: root }).map(slashed)
const imports = new Map(files.map(file => [file, [...readFileSync(join(root, file), 'utf8').matchAll(/from '(\.[^']+)'/g)].map(([, to]) => posix.join(slashed(dirname(file)), to!))]))
const importers = (of: Set<string>) => files.filter(file => imports.get(file)!.some(to => of.has(to)))
const isTest = (file: string) => file.endsWith('.test.ts'), testOf = (file: string) => file.replace(/\.ts$/, '.test.ts')

const near = importers(changed), tests = new Set(all ? files.filter(file => isTest(file) && !SLOW.test(file)) : [...changed, ...near].flatMap(file => [file, testOf(file)]).filter(file => isTest(file) && imports.has(file)))
// what all packets go through, and the fixtures
if ([...changed].some(file => /^(src\/(protocol|state\/handlers)|test\/fixtures)\//.test(file))) for (const file of files) if (file.startsWith('test/versions/') && isTest(file)) tests.add(file)

if (!tests.size) console.log('Nothing has changed that has a test')
else {
  console.log(all ? `${tests.size} test files` : `${tests.size} test files for ${changed.size} changed files`)
  const only = process.env['VERSION'] ?? VERSIONS.slice(-2).join(',')
  process.exitCode = spawnSync(process.execPath, ['--test', '--test-isolation=none', '--test-reporter=dot', '--test-timeout=60000', ...tests], { cwd: root, stdio: 'inherit', env: { ...process.env, VERSION: only } }).status ?? 1
}
