// Speaks MCP over stdin and stdout, so nothing else may write to stdout.
//   node mcp/server/index.ts --host 127.0.0.1 --port 19132 --username Steve
import { parseArgs } from 'node:util'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { setDefaults } from './defaults.ts'

for (const name of ['log', 'info', 'debug'] as const) console[name] = console.error

const { values } = parseArgs({ options: { host: { type: 'string' }, port: { type: 'string' }, version: { type: 'string' }, username: { type: 'string' }, 'sign-in': { type: 'boolean' }, commands: { type: 'boolean' }, help: { type: 'boolean' } } })
if (values.help) {
  console.error('node mcp/server/index.ts [--host H] [--port P] [--version V] [--username NAME] [--sign-in] [--commands]\nThe defaults for the tool connect; --commands offers run_command.')
  process.exit(0)
}
setDefaults({ host: values.host, port: values.port === undefined ? undefined : Number(values.port), version: values.version, username: values.username, signIn: values['sign-in'] })

// they write to the console when they are loaded
const [{ createServer }, { Players }, { join }] = await Promise.all([import('./server.ts'), import('./players.ts'), import('./joining.ts')])
const players = new Players(join), handle = serveStdio(() => createServer(players, { commands: values.commands }), { onerror: error => { console.error(error.message) } })

let isClosing = false
const close = async () => {
  if (isClosing) return
  isClosing = true
  await Promise.allSettled([players.close(), handle.close()])
  process.exit(0)
}
for (const event of ['end', 'close'] as const) process.stdin.once(event, () => { void close() })
for (const event of ['SIGINT', 'SIGTERM'] as const) process.once(event, () => { void close() })
