// Fails when a line, a branch or a function of src, or of a file of test/support that has a test of its own, is in no offline test: npm run coverage
import { spawnSync } from 'node:child_process'
import { existsSync, globSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..'), report = join(root, 'out/coverage/lcov.info')
const TESTS = ['src/**/*.test.ts', 'test/support/*.test.ts']
const SOURCES = ['src/**/*.ts', ...globSync(TESTS[1]!, { cwd: root }).map(path => path.replaceAll('\\', '/').replace('.test.ts', '.ts'))]
mkdirSync(join(root, 'out/coverage'), { recursive: true })
rmSync(report, { force: true })

const { status, stdout } = spawnSync(process.execPath, [
  '--test', '--test-timeout=120000', '--experimental-test-coverage', ...SOURCES.map(files => `--test-coverage-include=${files}`), ...[...TESTS, '**/*.d.ts'].map(files => `--test-coverage-exclude=${files}`),
  '--test-coverage-lines=100', '--test-coverage-branches=100', '--test-coverage-functions=100',
  '--test-reporter=./scripts/results.ts', '--test-reporter-destination=stdout', '--test-reporter=lcov', `--test-reporter-destination=${report}`,
  ...TESTS, 'test/versions/*.test.ts'
], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 2 ** 30 })
for (const line of stdout.split('\n')) if (line.startsWith('{"passed":false')) console.log(`FAILS  ${(JSON.parse(line) as { name: string }).name}`)
if (!existsSync(report)) throw new Error('The tests did not run')

const missing: string[] = [], loaded = new Set<string>()
let file = '', source: string[] = []
for (const line of readFileSync(report, 'utf8').split('\n')) {
  const [, key, value = ''] = /^(\w+):(.*)$/.exec(line.trim()) ?? []
  if (key === 'SF') {
    file = value.replaceAll('\\', '/').replace(root.replaceAll('\\', '/') + '/', '')
    source = readFileSync(join(root, file), 'utf8').split('\n')
    loaded.add(file)
  }
  const [at = '', ...rest] = value.split(','), hits = rest.at(-1)
  if (key === 'FNDA' && at === '0') missing.push(`${file}  function ${rest.join(',')}`)
  if ((key === 'DA' || key === 'BRDA') && (hits === '0' || hits === '-')) missing.push(`${file}:${at}  ${source[Number(at) - 1]?.trim().slice(0, 120)}`)
}
// node leaves out what no test loads; a file of types only has nothing to run
for (const path of globSync(SOURCES, { cwd: root }).map(path => path.replaceAll('\\', '/'))) {
  const code = readFileSync(join(root, path), 'utf8')
  if (!/\.(test|d)\.ts$/.test(path) && !loaded.has(path) && /^(export )?(default |async )?(const|function|class|let)\b/m.test(code)) missing.push(`${path}  is loaded by no test`)
}
for (const line of new Set(missing)) console.log(line)
console.log(missing.length ? `${new Set(missing).size} not covered` : `100% of ${loaded.size} files`)
if (missing.length || status !== 0) process.exitCode = 1
