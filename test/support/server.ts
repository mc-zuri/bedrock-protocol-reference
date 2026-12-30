// Real dedicated servers. A server runs where it is installed, in a world of its own; its server.properties is put
// back afterwards. BEDROCK_SERVERS is the folder that has a folder for each version.
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addPack } from './pack.ts'

const { BEDROCK_SERVERS, VERSION } = process.env
/** Servers that no version of minecraft-data fits: 1.19.63.01 calls a client of protocol 567 and of 568 outdated. */
const UNKNOWN = new Set(['1.19.63.01'])
const WORLD = 'protocol-reference-test'
const BACKUPS = join(import.meta.dirname, '../../out/server-properties')

/** The installed servers with their version in minecraft-data. Each has ports of its own from `port` on: another shard or version can run at the same time. */
export function installed (known: readonly string[], port: number): Array<{ build: string, version: string, port: number }> {
  if (!BEDROCK_SERVERS) return []
  const numbers = (build: string) => build.split('.').map(Number)
  return readdirSync(BEDROCK_SERVERS).filter(name => /^\d+(\.\d+){3}$/.test(name) && !UNKNOWN.has(name)).map((build, i) => {
    const [major, minor, patch = 0] = numbers(build)
    // the protocol of a patch is that of the last release before it: 1.21.43 is 1.21.42
    const version = known.filter(v => { const n = numbers(v); return n[0] === major && n[1] === minor && (n[2] ?? 0) <= patch }).at(-1)
      ?? (build.startsWith('1.19.0.') ? '1.19.1' : '')
    return { build, version, port: port + i * 2 }
  }).filter(({ version }) => version && (!VERSION || version === VERSION)).sort((a, b) => a.build.localeCompare(b.build, 'en', { numeric: true }))
}

function isRunning (pid: number): boolean {
  try { return process.kill(pid, 0) } catch { return false }
}

export interface Server { port: number, command: (line: string) => void, /** Waits for a line of the log. */ line: (pattern: RegExp, timeout?: number) => Promise<string>, stop: () => Promise<void> }

export interface ServerOptions { /** The name of its world, which is new each time. */ world?: string, /** With the pack of the tests: its forms and dialogues. */ pack?: boolean, /** For server.properties, over those of the tests. */ properties?: Record<string, string | number | boolean> }

export async function startServer (build: string, port: number, transport: 'raknet' | 'nethernet' = 'raknet', { world = WORLD, pack = false, properties }: ServerOptions = {}): Promise<Server> {
  const dir = join(BEDROCK_SERVERS!, build)
  const file = join(dir, 'server.properties')
  const backup = join(BACKUPS, `${build}.server.properties`)
  mkdirSync(BACKUPS, { recursive: true })
  const owner = join(BACKUPS, `${build}.pid`)
  if (existsSync(owner) && isRunning(Number(readFileSync(owner, 'utf8')))) throw new Error(`The server of ${build} is in use by another run`)
  const forget = () => { rmSync(join(dir, 'worlds', world), { recursive: true, force: true }) }
  const restore = () => {
    copyFileSync(backup, file)
    rmSync(backup)
    forget()
    rmSync(owner, { force: true })
  }
  if (existsSync(backup)) restore() // the last run was interrupted
  forget()
  writeFileSync(owner, String(process.pid))
  copyFileSync(file, backup)
  if (pack) addPack(join(dir, 'worlds', world), build)
  const set: Record<string, string | number | boolean> = {
    'server-name': `TEST reference ${build}`,
    'server-port': port,
    'server-portv6': port + 1,
    'online-mode': false,
    'allow-list': false,
    'white-list': false,
    'allow-cheats': true,
    'enable-lan-visibility': false,
    transport,
    'level-name': world,
    'level-type': 'FLAT',
    'level-seed': 1,
    gamemode: 'survival',
    difficulty: 'peaceful',
    'view-distance': 5,
    'tick-distance': 4,
    'default-player-permission-level': 'operator',
    ...properties
  }
  const kept = readFileSync(file, 'utf8').split(/\r?\n/).filter(line => !Object.keys(set).some(key => line.startsWith(key + '=')))
  writeFileSync(file, [...kept, ...Object.entries(set).map(([key, value]) => `${key}=${value}`), ''].join('\n'))

  const child = spawn(join(dir, process.platform === 'win32' ? 'bedrock_server.exe' : 'bedrock_server'), { cwd: dir, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
  let log = ''
  const readers = new Set<() => void>()
  child.stdout.on('data', data => { log += data; for (const read of [...readers]) read() })
  child.stdin.on('error', () => {})
  const kill = () => { child.kill() }
  process.once('exit', kill)
  const exited = new Promise<void>(resolve => child.once('exit', () => { process.off('exit', kill); restore(); resolve(); for (const read of [...readers]) read() }))
  const line = (pattern: RegExp, timeout = 60_000, from = log.length) => new Promise<string>((resolve, reject) => {
    const done = () => { clearTimeout(timer); readers.delete(read) }
    const read = () => {
      const found = pattern.exec(log.slice(from))
      if (found) { done(); resolve(found[0]) } else if (child.exitCode !== null) { done(); reject(new Error(`${build} has stopped: ${log.slice(-400)}`)) }
    }
    const timer = setTimeout(() => { done(); reject(new Error(`${build} did not write ${pattern}: ${log.slice(-400)}`)) }, timeout)
    readers.add(read)
    read()
  })
  const stop = async () => {
    child.stdin.write('stop\n')
    const timer = setTimeout(() => child.kill(), 15_000)
    await exited
    clearTimeout(timer)
  }
  try {
    await line(/Server started/i, 90_000, 0)
  } catch (error) {
    if (child.exitCode === null) await stop()
    throw error
  }
  return { port, command: text => { child.stdin.write(text + '\n') }, line, stop }
}
