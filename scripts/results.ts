// A test reporter for validate.ts: one line of JSON for each test that ran. Suites and skipped tests are left out.
interface Event { type: string, data: { name?: string, file?: string, skip?: string | boolean, details?: { type?: string } } }

export default async function * (events: AsyncIterable<Event>): AsyncGenerator<string> {
  for await (const { type, data } of events) {
    if ((type !== 'test:pass' && type !== 'test:fail') || data.details?.type === 'suite' || (data.skip !== undefined && data.skip !== false)) continue
    yield JSON.stringify({ passed: type === 'test:pass', name: `${data.file?.replaceAll('\\', '/').replace(/^.*packages\//, '')}: ${data.name}` }) + '\n'
  }
}
