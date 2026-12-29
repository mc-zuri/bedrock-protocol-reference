// Client-side slash commands correlated by origin UUID (command_request -> command_output).
import { randomUUID } from 'node:crypto'
import { ActionError } from '../errors.ts'
import type { Client } from './client.ts'
import type { Wait } from './waiter.ts'
import { commandRequest } from '../protocol/codecs/command_request.ts'
import type { PacketsIn } from '../protocol/packets.ts'

export interface CommandResult {
  readonly command: string
  readonly ok: boolean
  readonly successCount: number
  readonly messages: readonly string[]
  readonly output: PacketsIn['command_output']['output']
}

export class CommandError extends ActionError {
  readonly command: string
  readonly messages: readonly string[]

  constructor (command: string, messages: readonly string[]) {
    super('refused', `/${command} failed${messages.length ? `: ${messages.join('; ')}` : ''}`)
    this.command = command
    this.messages = messages
  }
}

export class Commands {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  /** Runs a command (with or without leading slash) and waits for its command_output. */
  async run (command: string, wait?: Wait): Promise<CommandResult> {
    const uuid = randomUUID(), { outputs } = this.client.state.commands
    this.client.send('command_request', commandRequest(this.client.state, { command, uuid }))
    const packet = await this.client.until(() => outputs.get(uuid), `command_output for ${command}`, wait)
    outputs.delete(uuid)
    const messages = packet.output.map(line => `${line.message_id}${line.parameters.length ? ` [${line.parameters.join(', ')}]` : ''}`)
    return { command, ok: packet.success_count > 0, successCount: packet.success_count, messages, output: packet.output }
  }

  /** Runs a command and throws CommandError if successCount is 0. */
  async must (command: string, wait?: Wait): Promise<CommandResult> {
    const result = await this.run(command, wait)
    if (!result.ok) throw new CommandError(command, result.messages)
    return result
  }
}
