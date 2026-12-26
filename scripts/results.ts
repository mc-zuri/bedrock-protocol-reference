// A test reporter for validate.ts and coverage.ts: one line of JSON for each test that ran, with the suites that it is in.
// Skipped tests are left out, and so are suites, except for one that fails by itself: its tests did not run.
interface Event { type: string, data: { name?: string, file?: string, nesting?: number, skip?: string | boolean, details?: { type?: string, error?: { failureType?: string } } } }

export default async function * (events: AsyncIterable<Event>): AsyncGenerator<string> {
  let path: string[] = []
  for await (const { type, data: { name = '', file = '', nesting = 0, skip = false, details } } of events) {
    if (type === 'test:start') path = [...path.slice(0, nesting), name]
    if ((type !== 'test:pass' && type !== 'test:fail') || skip !== false) continue
    if (details?.type === 'suite' && (type === 'test:pass' || details.error?.failureType === 'subtestsFailed')) continue
    yield JSON.stringify({ passed: type === 'test:pass', name: [file.replaceAll('\\', '/').replace(/^.*packages\//, ''), ...path.slice(0, nesting), name].join(' > ') }) + '\n'
  }
}
