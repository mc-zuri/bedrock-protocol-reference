// A server for tests: it says what the test wants.
import type { Connection } from '../../src/client/connection.ts'
import type { PacketsIn, PacketsOut } from '../../src/protocol/packets.ts'

type Sent = { [Name in keyof PacketsOut]: { name: Name, params: PacketsOut[Name] } }[keyof PacketsOut]

/** A packet of the server with the fields that a test is about: the versions have different ones. */
export const packet = <Name extends keyof PacketsIn>(_name: Name, params: object): PacketsIn[Name] => params as PacketsIn[Name]

export class FakeConnection implements Connection {
  readonly sent: Sent[] = []
  closed = false
  private readonly listeners = new Map<string, Array<(value: never) => void>>()

  on (event: string, listener: (value: never) => void): this {
    this.listeners.set(event, [...this.listeners.get(event) ?? [], listener])
    return this
  }

  queue<Name extends keyof PacketsOut> (name: Name, params: PacketsOut[Name]): void { this.sent.push({ name, params } as Sent) }
  close (): void { this.closed = true }
  emit (event: string, value?: unknown): void { for (const listener of this.listeners.get(event) ?? []) listener(value as never) }
  receive (name: keyof PacketsIn, params: object): void { this.emit('packet', { data: { name, params } }) }

  names (): string[] { return this.sent.map(({ name }) => name) }
}
