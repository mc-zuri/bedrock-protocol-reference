import type { Handler } from './handler.ts'

/** Stores command_output by origin UUID so client.commands.run() can resolve it. */
export const commandOutput: Handler<'command_output'> = ({ commands }, packet) => {
  commands.outputs.set(packet.origin.uuid, packet)
}
