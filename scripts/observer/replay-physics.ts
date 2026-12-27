// Replays vanilla physics recordings (BFX fixtures from bedrock-observer / bedrock-data-tests) through our Client + BedrockPhysicsEngine
// and verifies that our client produces the exact vanilla player_auth_input packets byte-for-byte.
//   node scripts/observer/replay-physics.ts [--dir=<path>] [build...]
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { brotliDecompressSync } from 'node:zlib'
import { Client } from '../../src/client/client.ts'
import { ManualClock } from '../../src/client/clock.ts'
import { BedrockPhysicsEngine } from '../../src/physics/bedrock.ts'
import type { PacketsIn, PacketsOut } from '../../src/protocol/packets.ts'
import { Wire } from '../../src/protocol/wire.ts'
import { ControlKey, clearKeys, setKey, setLook } from '../../src/state/input.ts'
import { FakeConnection } from '../../test/support/fake-connection.ts'

interface BinaryPacket { readonly direction: 'C' | 'S', readonly raw: Buffer }
interface BinarySetup { readonly name: string, readonly meta: Record<string, unknown>, readonly packets: readonly BinaryPacket[] }
interface BinaryCase { readonly name: string, readonly setup: number, readonly meta: Record<string, unknown>, readonly packets: readonly BinaryPacket[] }
interface BinaryFixtures { readonly header: Record<string, unknown>, readonly setups: readonly BinarySetup[], readonly cases: readonly BinaryCase[] }

const WORLD_PACKETS = new Set(['level_chunk', 'subchunk', 'client_cache_miss_response', 'update_block', 'update_subchunk_blocks'])

const RAW_KEYS: ReadonlyArray<readonly [string, string]> = [
  ['up', 'up'], ['down', 'down'], ['left', 'left'], ['right', 'right'], ['jumpDown', 'jump_down'], ['sneakDown', 'sneak_down'],
  ['sprintDown', 'sprint_down'], ['ascend', 'ascend'], ['descend', 'descend'], ['changeHeight', 'change_height'],
  ['wantUpSlow', 'want_up_slow'], ['wantDownSlow', 'want_down_slow'], ['sneakToggleDown', 'sneak_toggle_down'],
  ['upLeft', 'up_left'], ['upRight', 'up_right'], ['downLeft', 'down_left'], ['downRight', 'down_right']
]

function readFixtures (path: string): BinaryFixtures {
  const data = brotliDecompressSync(readFileSync(path))
  let at = 0
  const fail = (what: string): never => { throw new Error(`${path}: ${what} at byte ${at}`) }
  const readLength = (): number => {
    let value = 0
    for (let shift = 0; ; shift += 7) {
      const byte = data[at++] ?? fail('cut short')
      value |= (byte & 0x7f) << shift
      if (!(byte & 0x80)) return value
    }
  }
  const take = (length: number): Buffer => {
    if (at + length > data.length) fail('cut short')
    const bytes = data.subarray(at, at + length)
    at += length
    return bytes
  }
  const readInt32 = (): number => take(4).readInt32LE()
  const readText = (): string => take(readLength()).toString('utf8')
  const readJson = (): Record<string, unknown> => {
    const value = readText()
    return value ? JSON.parse(value) as Record<string, unknown> : {}
  }
  const readPackets = (): BinaryPacket[] => Array.from({ length: readInt32() }, () => {
    const direction = take(1).toString('latin1')
    if (direction !== 'C' && direction !== 'S') fail(`direction ${direction}`)
    return { direction: direction as 'C' | 'S', raw: take(readInt32()) }
  })
  if (!take(3).equals(Buffer.from('BFX'))) fail('not a BFX fixture file')
  if (take(1)[0] !== 1) fail('unsupported BFX version')
  const header = readJson()
  const setups = Array.from({ length: readInt32() }, () => ({ name: readText(), meta: readJson(), packets: readPackets() }))
  const cases = Array.from({ length: readInt32() }, () => ({ name: readText(), setup: readInt32(), meta: readJson(), packets: readPackets() }))
  return { header, setups, cases }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function flagsOf (data: unknown): Set<string> {
  if (Array.isArray(data)) return new Set(data.map(String))
  return new Set(isRecord(data) ? Object.entries(data).filter(([name, set]) => set === true && name !== '_value').map(([name]) => name) : [])
}

const json = (value: unknown): string => JSON.stringify(value, (_k, v: unknown) => (typeof v === 'bigint' ? `${v}n` : v))

function firstDiff (expected: unknown, actual: unknown, path = ''): string | undefined {
  if (json(expected) === json(actual)) return undefined
  if (isRecord(expected) && isRecord(actual)) {
    for (const key of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
      const found = firstDiff(expected[key], actual[key], `${path}.${key}`)
      if (found) return found
    }
  }
  return `${path || '(packet)'}: vanilla ${json(expected)}, ours ${json(actual)}`
}

interface BuildSummary { build: string, version: string, passed: number, failed: number, inputs: number, failures: string[] }

function replayBuild (file: string, build: string): BuildSummary {
  const fixtures = readFixtures(file)
  const version = String(fixtures.header['version'])
  const wire = new Wire(version)
  const connection = new FakeConnection()
  const clock = new ManualClock()
  const physics = new BedrockPhysicsEngine({ autoJump: true })
  const client = new Client(connection, version, { clock, physics })

  const feedServer = (packet: BinaryPacket): void => {
    if (packet.direction !== 'S') return
    const decoded = wire.read(packet.raw)
    connection.receive(decoded.name as keyof PacketsIn, decoded.params as object)
  }

  for (const packet of fixtures.setups[0]?.packets ?? []) feedServer(packet)
  connection.emit('spawn')
  client.step()
  connection.sent.length = 0

  let passed = 0, failed = 0, totalInputs = 0
  const failures: string[] = []
  const f = Math.fround
  const flagged = client.state.globals.version.protocol >= 729 // 1.21.30+

  for (const testCase of fixtures.cases) {
    const start = Number(testCase.meta['start'] ?? 0)
    let started = false
    let checked = 0
    let error: string | undefined

    for (let at = 0; at < testCase.packets.length; at++) {
      const packet = testCase.packets[at]!
      if (packet.direction === 'S') {
        feedServer(packet)
        continue
      }
      const decoded = wire.read(packet.raw)
      if (decoded.name !== 'player_auth_input') continue
      if (at < start) continue
      const params = decoded.params as Record<string, unknown>
      const position = params['position'] as { x: number, y: number, z: number }
      const delta = params['delta'] as { x: number, y: number, z: number }
      const flags = flagsOf(params['input_data'])
      const tick = BigInt(params['tick'] as bigint | number)
      const yaw = Number(params['yaw'])
      const pitch = Number(params['pitch'])
      const headYaw = Number(params['head_yaw'])
      const interactRotation = params['interact_rotation'] as { x: number, z: number } | undefined
      const cameraOrientation = params['camera_orientation'] as { x: number, y: number, z: number } | undefined

      if (!started) {
        started = true
        client.step()
        physics.reset({
          position: { x: position.x, y: f(f(position.y) - f(physics.eyeHeight)), z: position.z },
          velocity: delta,
          onGround: flags.has('vertical_collision') || !flagged,
          collidedVertically: flags.has('vertical_collision') || !flagged,
          collidedHorizontally: flags.has('horizontal_collision')
        })
        client.state.player.tick = tick + 1n
        connection.sent.length = 0
        continue
      }

      // Apply keys, raw bits, and camera overrides via our InputState, then run 1 simulation tick.
      const { input } = client.state
      clearKeys(input)
      setKey(input, ControlKey.Forward, flags.has('up'))
      setKey(input, ControlKey.Back, flags.has('down'))
      setKey(input, ControlKey.Left, flags.has('left'))
      setKey(input, ControlKey.Right, flags.has('right'))
      setKey(input, ControlKey.Jump, flags.has('jump_down'))
      setKey(input, ControlKey.Sneak, flags.has('sneak_down'))
      setKey(input, ControlKey.Sprint, flags.has('sprint_down'))
      input.raw = Object.fromEntries(RAW_KEYS.map(([key, flag]) => [key, flags.has(flag)]))
      setLook(input, { pitch, yaw })
      input.camera.headYaw = headYaw
      input.camera.interactRotation = interactRotation
      input.camera.orientation = cameraOrientation

      client.step()
      const sent = connection.sent.filter(p => p.name === 'player_auth_input')
      connection.sent.length = 0
      if (sent.length !== 1) {
        error = `${testCase.name}: tick ${tick}: sent ${sent.length} player_auth_input packets`
        break
      }
      const outBytes = wire.write({ name: 'player_auth_input', params: sent[0]!.params as PacketsOut['player_auth_input'] })
      if (!outBytes.equals(packet.raw)) {
        const ours = wire.read(outBytes).params
        error = `${testCase.name}: input #${checked} (tick ${tick}) differs: ${firstDiff(params, ours) ?? 'same fields, different bytes'}`
        break
      }
      checked++
      totalInputs++
    }

    // Drain any remaining world packets if the case errored early so later cases still see the same world
    if (error) {
      for (const packet of testCase.packets) {
        if (packet.direction === 'S' && WORLD_PACKETS.has(wire.read(packet.raw).name)) feedServer(packet)
      }
      failed++
      failures.push(error)
    } else if (client.problems.length) {
      failed++
      failures.push(`${testCase.name}: client problem: ${client.problems.splice(0).map(e => e.message).join('; ')}`)
    } else {
      passed++
    }
  }

  return { build, version, passed, failed, inputs: totalInputs, failures }
}

const args = process.argv.slice(2)
const dirArg = args.find(a => a.startsWith('--dir='))
const dir = dirArg ? dirArg.slice('--dir='.length) : 'E:/github/bedrock-data-tests/test/fixtures/physics'
const requested = args.filter(a => !a.startsWith('--'))

if (!existsSync(dir)) {
  console.error(`Physics fixtures directory not found: ${dir}`)
  process.exit(1)
}

const available = readdirSync(dir).filter(f => f.endsWith('.bin')).map(f => f.slice(0, -4)).sort()
const builds = requested.length ? requested : available
let totalPassed = 0, totalFailed = 0, totalInputs = 0

for (const build of builds) {
  const file = join(dir, `${build}.bin`)
  if (!existsSync(file)) { console.error(`Missing fixture: ${file}`); continue }
  const summary = replayBuild(file, build)
  totalPassed += summary.passed
  totalFailed += summary.failed
  totalInputs += summary.inputs
  const status = summary.failed === 0 ? 'OK' : `FAIL (${summary.failed})`
  console.log(`${build.padEnd(10)} (${summary.version.padEnd(8)})  ${String(summary.passed).padStart(3)}/${String(summary.passed + summary.failed).padEnd(3)} cases  ${String(summary.inputs).padStart(5)} ticks  ${status}`)
  for (const line of summary.failures.slice(0, 5)) console.log(`    ! ${line}`)
}
console.log(`\nTotal: ${totalPassed}/${totalPassed + totalFailed} cases passed, ${totalInputs} player_auth_input ticks verified byte-for-byte`)
process.exitCode = totalFailed ? 1 : 0
