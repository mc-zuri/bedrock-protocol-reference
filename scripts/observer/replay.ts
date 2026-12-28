// Replays whole recordings of the vanilla client, and shows what our client does differently: npm run observer:replay -- <what>...
//   <what>        a build and how the names of its scenarios start: 1.26.60, 1.26.60/java_; /protocol_forms is of all builds
//   --movement    only player_auth_input decides
//   --case=<part> shows the cases with this in their names, each with all that differs
//   --top=20      how many groups to show
// All results are in out/replay.json. Known differences are in known.json, by "<build>/<scenario>/<case>", with the reason.
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { Worker, isMainThread, parentPort } from 'node:worker_threads'
import { sessions, type Session } from './session/paths.ts'
import { replay, type SessionResult } from './session/replay.ts'
import { byMovement, byPacket, judge, type Group, type Known, type Status } from './session/report.ts'

/** Scenarios that the observer no longer has, of which a recording is left whose chunks are nowhere. They are played when named in full. */
const RETIRED = new Set(['physics_ground', 'physics_collision', 'physics_fluids', 'probe'])

if (isMainThread) await main()
else parentPort!.on('message', (session: Session) => { parentPort!.postMessage(played(session)) })

/** A session that breaks the replay does not stop the others. */
function played (session: Session): SessionResult {
  try { return replay(session) } catch (error) { return { ...session, time: 0, cases: [], unread: {}, missingBlobs: 0, error: (error as Error).stack ?? String(error) } }
}

/** The longest first, so that no long one is left at the end. */
async function playAll (todo: Session[]): Promise<SessionResult[]> {
  const queue = todo.map(session => ({ session, size: statSync(session.file).size })).sort((a, b) => b.size - a.size).map(({ session }) => session)
  const results: SessionResult[] = [], threads = Math.min(queue.length, 12, Math.max(1, os.availableParallelism() - 3))
  await Promise.all(Array.from({ length: threads }, () => new Promise<void>((done, fail) => {
    const worker = new Worker(import.meta.filename)
    const next = () => {
      const session = queue.shift()
      if (session) worker.postMessage(session)
      else worker.terminate().then(() => { done() }, fail)
    }
    worker.on('message', (result: SessionResult) => { results.push(result); next() })
    worker.on('error', fail)
    next()
  })))
  return results
}

function show (title: string, groups: Group[], top: number): void {
  if (!groups.length) return
  console.log(`\n${title}`)
  for (const { what, cases, scenarios, example } of groups.slice(0, top)) {
    console.log(`${String(cases).padStart(6)}  ${what.slice(0, 160)}\n        in ${scenarios.slice(0, 5).join(', ')}${scenarios.length > 5 ? ` and ${scenarios.length - 5} more` : ''}; ${example.slice(0, 260)}`)
  }
  if (groups.length > top) console.log(`        and ${groups.length - top} more groups`)
}

async function main (): Promise<void> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { movement: { type: 'boolean', default: false }, case: { type: 'string' }, top: { type: 'string', default: '20' } } })
  const left = new Set<string>()
  const todo = sessions().filter(({ build, scenario }) => positionals.some(what => {
    const [version = '', start = ''] = what.split('/')
    if ((version && !`${build}.`.startsWith(`${version}.`)) || !scenario.startsWith(start)) return false
    if (!RETIRED.has(scenario) || start === scenario) return true
    left.add(`${build}/${scenario}`)
    return false
  }))
  if (!todo.length) throw new Error(positionals.length ? `No recordings of ${positionals.join(', ')}` : 'Say what to replay: 1.26.60, 1.26.60/java_, /protocol_forms')
  const known = JSON.parse(readFileSync(join(import.meta.dirname, 'known.json'), 'utf8')) as Known
  const results = await playAll(todo), cases = judge(results, known, values.movement)
  const out = resolve(import.meta.dirname, '../../out')
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'replay.json'), JSON.stringify({ cases, sessions: results.map(({ cases: _cases, ...session }) => session) }, undefined, 1))

  const count = (of: typeof cases, ...statuses: Status[]) => of.filter(({ status }) => statuses.includes(status)).length
  if (values.case !== undefined) {
    for (const { id, status, inputs, differ, input, packets, problems } of cases.filter(({ name }) => name.includes(values.case!))) {
      console.log(`${status.padEnd(8)}  ${id}: ${differ} of ${inputs} inputs differ`)
      if (input) console.log(`          input ${input.at} (tick ${input.tick}): ${input.differs.join(' ')}\n          ${input.detail}`)
      for (const what of [...packets, ...problems]) console.log(`          ${what}`)
    }
  } else {
    console.log(`${'scenario'.padEnd(30)} ${['cases', 'pass', 'movement', 'known', 'no world'].map(name => name.padStart(8)).join(' ')}`)
    for (const [scenario, of = []] of Object.entries(Object.groupBy(cases, ({ scenario }) => scenario.replace(/_\d+$/, '_*'))).sort(([a], [b]) => a.localeCompare(b))) {
      const compared = of.filter(({ status }) => status !== 'empty')
      const numbers = [compared.length, count(of, 'pass', 'fixed'), compared.filter(({ input }) => !input).length, count(of, 'known'), count(of, 'no world')]
      console.log(`${scenario.padEnd(30)} ${numbers.map(n => String(n).padStart(8)).join(' ')}`)
    }
    show('The first input that differs', byMovement(cases), Number(values.top))
    if (!values.movement) show('Other packets', byPacket(cases), Number(values.top))
  }
  const unread = new Map<string, number>()
  for (const result of results) for (const [what, n] of Object.entries(result.unread)) unread.set(what, (unread.get(what) ?? 0) + n)
  if (unread.size) console.log(`\nPackets that can not be read: ${[...unread].map(([what, n]) => `${what} (${n})`).join(', ')}`)
  for (const { file, error } of results) if (error) console.log(`Not played: ${file}: ${error}`)
  for (const [why, of = []] of Object.entries(Object.groupBy(results.filter(({ skipped }) => skipped), ({ skipped }) => skipped!))) console.log(`Not played, ${why}: ${of.length} recordings, such as ${of[0]!.file}`)
  for (const { id, status } of cases) if (status === 'fixed') console.log(`Passes now, take it out of known.json: ${id}`)
  if (left.size) console.log(`Not played, retired: ${[...left].join(', ')}`)
  const broken = results.filter(({ error }) => error).length
  const near = cases.reduce((sum, one) => sum + one.near, 0)
  if (near) console.log(`${near} inputs of who rides, has just got off or digs are only near: their recordings do not say the time`)
  const missing = results.filter(({ missingBlobs }) => missingBlobs).length
  if (count(cases, 'no world')) console.log(`${missing} sessions name blobs that are nowhere: npm run observer:blobs gathers those of all recordings`)
  console.log(`\n${count(cases, 'pass')} passed, ${count(cases, 'fail')} failed, ${count(cases, 'known')} known, ${count(cases, 'no world')} without the world, ${count(cases, 'empty')} without input; ${results.length} recordings${broken ? `, ${broken} NOT PLAYED` : ''}`)
  process.exitCode = count(cases, 'fail', 'fixed') || broken ? 1 : 0
}
