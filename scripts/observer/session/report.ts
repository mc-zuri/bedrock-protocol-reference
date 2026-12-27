// What the results of many sessions say: which case failed, and which ones for the same reason.
import type { CaseResult, SessionResult } from './replay.ts'

/** "no world": blocks are missing. "empty": the client sent no input in the case, so nothing is compared. "fixed": it is known to fail, and passes. */
export type Status = 'pass' | 'fail' | 'known' | 'fixed' | 'no world' | 'empty'

export interface Judged extends CaseResult {
  /** "1.26.60.5/java_flight/f_fly_up", as in known.json. */
  id: string
  scenario: string
  status: Status
  /** What it is grouped by. */
  movement: string | undefined
}

export type Known = Readonly<Record<string, string>>

/** The observer runs a case again when its own checks fail, and a scenario when it has changed: the last recording of a case counts. */
function latest (results: readonly SessionResult[]): Map<string, { scenario: string, result: CaseResult }> {
  const found = new Map<string, { scenario: string, result: CaseResult }>()
  for (const { build, scenario, cases } of results.toSorted((a, b) => a.time - b.time)) {
    for (const result of cases) found.set(`${build}/${scenario}/${result.name}`, { scenario, result })
  }
  return found
}

function statusOf ({ inputs, input, packets, problems, noWorld }: CaseResult, known: boolean, onlyMovement: boolean): Status {
  if (!inputs) return 'empty'
  const failed = input !== undefined || (!onlyMovement && packets.length + problems.length > 0)
  if (!failed) return known ? 'fixed' : 'pass'
  return known ? 'known' : noWorld ? 'no world' : 'fail'
}

export const judge = (results: readonly SessionResult[], known: Known, onlyMovement = false): Judged[] =>
  [...latest(results)].map(([id, { scenario, result }]) => ({ ...result, id, scenario, status: statusOf(result, id in known, onlyMovement), movement: result.input?.differs.join(' ') }))

export interface Group { what: string, cases: number, scenarios: string[], example: string }

/** The failed cases by the fields that differ first in their inputs. */
export const byMovement = (cases: readonly Judged[]): Group[] =>
  group(cases, ({ movement }) => movement === undefined ? [] : [movement], ({ input }) => input ? `, input ${input.at} (tick ${input.tick}), ${input.detail}` : '')

/** The failed cases by what is wrong with their other packets, and by what the client could not handle. A case can be in several. */
export const byPacket = (cases: readonly Judged[]): Group[] => group(cases, ({ packets, problems }) => [...packets, ...new Set(problems.map(problem => `problem: ${problem}`))])

function group (cases: readonly Judged[], keys: (one: Judged) => string[], detail: (one: Judged) => string = () => ''): Group[] {
  const groups = new Map<string, Judged[]>()
  for (const one of cases) if (one.status === 'fail') for (const key of keys(one)) groups.set(key, [...groups.get(key) ?? [], one])
  return [...groups].map(([what, of]) => ({
    what, cases: of.length, scenarios: [...new Set(of.map(({ scenario }) => scenario))], example: of[0]!.id + detail(of[0]!)
  })).sort((a, b) => b.cases - a.cases)
}
