// Strict byte-for-byte physics replay against real vanilla recordings:
//   - BFX fixtures (E:/github/bedrock-data-tests/test/fixtures/physics/<build>.bin): verifies every tick's outbound
//     packets in exact order, with zero extra packets, on the exact tick, byte-for-byte.
//   - Raw bedrock-observer recordings (--raw <buildDir>): replays prismarine_physics/*.proxy.bin using cached chunk
//     blobs (%LOCALAPPDATA%/bedrock-observer/blobs) and additionally verifies legacy (<1.20.50) C->S move_player
//     packets byte-for-byte on the exact landing tick!
//
// Usage:
//   node scripts/observer/replay-physics.ts [--dir=<bfxDir>] [build...]
//   node scripts/observer/replay-physics.ts --raw <observerBuildDir> [--version=<ver>] [--blobs=<blobsDir>] [--case=<name>]
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import os from 'node:os'
import { basename, join } from 'node:path'
import { brotliDecompressSync } from 'node:zlib'
import { Client } from '../../src/client/client.ts'
import { ManualClock } from '../../src/client/clock.ts'
import { BedrockPhysicsEngine } from '../../src/physics/bedrock.ts'
import type { PacketsIn } from '../../src/protocol/packets.ts'
import { VERSIONS, type BedrockVersion } from '../../src/protocol/versions.ts'
import { Wire, type AnyPacket } from '../../src/protocol/wire.ts'
import { ControlKey, clearKeys, setKey, setLook } from '../../src/state/input.ts'
import { hashOf } from '../../src/state/world.ts'
import { FakeConnection } from '../../test/support/fake-connection.ts'

interface BinaryPacket { readonly direction: 'C' | 'S', readonly raw: Buffer }
interface BinarySetup { readonly name: string, readonly meta: Record<string, unknown>, readonly packets: readonly BinaryPacket[] }
interface BinaryCase { readonly name: string, readonly setup: number, readonly meta: Record<string, unknown>, readonly packets: readonly BinaryPacket[] }
interface BinaryFixtures { readonly header: Record<string, unknown>, readonly setups: readonly BinarySetup[], readonly cases: readonly BinaryCase[] }

const WORLD_PACKETS = new Set(['level_chunk', 'subchunk', 'client_cache_miss_response', 'update_block', 'update_subchunk_blocks'])
const CHUNK_INFRA = new Set(['subchunk_request', 'client_cache_blob_status'])
const MOVEMENT_OUT = new Set(['player_auth_input', 'move_player'])

const RAW_KEYS: ReadonlyArray<readonly [string, string]> = [
  ['up', 'up'], ['down', 'down'], ['left', 'left'], ['right', 'right'], ['jumpDown', 'jump_down'], ['sneakDown', 'sneak_down'],
  ['sprintDown', 'sprint_down'], ['ascend', 'ascend'], ['descend', 'descend'], ['changeHeight', 'change_height'],
  ['wantUpSlow', 'want_up_slow'], ['wantDownSlow', 'want_down_slow'], ['sneakToggleDown', 'sneak_toggle_down'],
  ['upLeft', 'up_left'], ['upRight', 'up_right'], ['downLeft', 'down_left'], ['downRight', 'down_right']
]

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

function applyVanillaInput (client: Client, params: Record<string, unknown>): void {
  const flags = flagsOf(params['input_data'])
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
  setLook(input, { pitch: Number(params['pitch']), yaw: Number(params['yaw']) })
  input.camera.headYaw = Number(params['head_yaw'])
  input.camera.interactRotation = params['interact_rotation'] as { x: number, z: number } | undefined
  input.camera.orientation = params['camera_orientation'] as { x: number, y: number, z: number } | undefined
}

interface BuildSummary { build: string, version: string, passed: number, failed: number, inputs: number, moves: number, failures: string[] }

function replayBfxBuild (file: string, build: string): BuildSummary {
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

      // Strict check: exact tick number must match vanilla
      if (client.state.player.tick !== tick) {
        error = `${testCase.name}: input #${checked} tick mismatch: vanilla ${tick}, ours ${client.state.player.tick}`
        break
      }

      applyVanillaInput(client, params)
      client.step()

      // Strict check: ignore only chunk-requesting infra; EVERY other emitted packet is checked (no unexpected extra packets!)
      const sent = connection.sent.filter(p => !CHUNK_INFRA.has(p.name))
      connection.sent.length = 0

      // On <1.20.50 a landing tick emits [move_player, player_auth_input] (BFX fixtures strip C->S move_player);
      // on >=1.20.50 (or non-landing ticks) it MUST be strictly [player_auth_input].
      const legacy = client.state.globals.version.legacyMoveReport
      const expectedOrder = legacy && sent.length === 2 && sent[0]?.name === 'move_player' && sent[1]?.name === 'player_auth_input'
        ? ['move_player', 'player_auth_input']
        : ['player_auth_input']
      const actualOrder = sent.map(p => p.name)
      if (json(actualOrder) !== json(expectedOrder)) {
        error = `${testCase.name}: tick ${tick}: unexpected packets: expected [${expectedOrder.join(', ')}], ours [${actualOrder.join(', ')}]`
        break
      }
      // Verify any legacy move_player also serializes cleanly
      for (const p of sent) {
        if (p.name === 'move_player') wire.write({ name: p.name, params: p.params } as AnyPacket)
      }
      const authPkt = sent.at(-1)!
      const outBytes = wire.write({ name: authPkt.name, params: authPkt.params } as AnyPacket)
      if (!outBytes.equals(packet.raw)) {
        const ours = wire.read(outBytes).params
        error = `${testCase.name}: input #${checked} (tick ${tick}) differs: ${firstDiff(params, ours) ?? 'same fields, different bytes'}`
        break
      }
      checked++
      totalInputs++
    }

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

  return { build, version, passed, failed, inputs: totalInputs, moves: 0, failures }
}

function versionForBuild (buildName: string): BedrockVersion {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(buildName)
  if (!m) throw new Error(`Cannot infer version from build folder: ${buildName}`)
  const [major, minor, patch] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const found = VERSIONS.find(v => { const [a, b, c] = v.split('.').map(Number); return a === major && b === minor && (c === patch || c === patch + 1) })
    ?? VERSIONS.filter(v => { const [a, b, c = 0] = v.split('.').map(Number); return a === major && b === minor && c <= patch }).at(-1)
  if (!found) throw new Error(`No minecraft-data version for ${buildName}`)
  return found
}

const SERVER_KEPT = new Set([
  'start_game', 'play_status', 'respawn', 'level_chunk', 'subchunk', 'client_cache_miss_response', 'update_block',
  'update_subchunk_blocks', 'move_player', 'correct_player_move_prediction', 'set_entity_motion', 'update_attributes',
  'mob_effect', 'movement_effect', 'set_entity_data', 'set_player_game_type', 'update_abilities', 'adventure_settings'
])

interface SessionEntry {
  kind: 'S' | 'C' | 'L'
  ns: bigint
  bytes: Buffer
}

function readFullRecording (file: string): SessionEntry[] {
  const data = readFileSync(file)
  let at = 0
  const varint = (): number => {
    let v = 0, s = 0, b: number
    do { b = data.readUInt8(at++); v += (b & 0x7f) * 2 ** s; s += 7 } while (b >= 0x80)
    return v
  }
  const headerLen = varint()
  at += headerLen // version header
  const entries: SessionEntry[] = []
  while (at < data.length) {
    const kind = String.fromCharCode(data.readUInt8(at++)) as 'S' | 'C' | 'L'
    const ns = data.readBigInt64LE(at); at += 8
    if (kind === 'L') {
      const len = varint()
      entries.push({ kind, ns, bytes: data.subarray(at, at + len) })
      at += len
    } else {
      const len = data.readUInt32LE(at); at += 4
      entries.push({ kind, ns, bytes: data.subarray(at, at + len) })
      at += len
    }
  }
  return entries
}

/**
 * Replays a full-session bedrock-observer prismarine_physics .proxy.bin file using test-case-start/end markers
 * and local chunk blobs, verifying BOTH player_auth_input AND (<1.20.50) C->S move_player byte-for-byte,
 * in exact order, with zero extra/missing packets, on the exact tick!
 */
function replaySessionFile (file: string, version: BedrockVersion, blobsDir: string, onlyCase?: string): BuildSummary {
  const entries = readFullRecording(file)
  const wire = new Wire(version)
  const substitutes = join(blobsDir, 'substitutes', version)
  const loadBlob = (hash: string): Buffer | undefined => {
    for (const candidate of [join(blobsDir, `${hash}.bin`), join(substitutes, `${hash}.bin`)]) {
      if (existsSync(candidate)) return readFileSync(candidate)
    }
    return undefined
  }

  // Extract case boundaries from 'L' JSON log records and decode relevant packets
  const cases: Array<{ name: string, start: bigint, end: bigint }> = []
  const packets: Array<{ serverbound: boolean, ns: bigint, name: string, params: Record<string, unknown>, raw: Buffer }> = []
  const blobHashes = new Set<string>()

  for (const e of entries) {
    if (e.kind === 'L') {
      try {
        const parsed = JSON.parse(e.bytes.toString('utf8')) as { data?: Record<string, unknown> }
        const log = parsed.data
        if (log?.['type'] === 'test-case-start') cases.push({ name: String(log['name']), start: e.ns, end: 1n << 62n })
        const open = cases.at(-1)
        if (log?.['type'] === 'test-case-end' && open?.end === 1n << 62n) open.end = e.ns
      } catch { /* ignore non-JSON log */ }
      continue
    }
    const serverbound = e.kind === 'S'
    let pkt
    try { pkt = wire.read(e.bytes) } catch { continue }
    if (!serverbound && pkt.name === 'start_game' && 'itemstates' in pkt.params && Array.isArray(pkt.params.itemstates)) {
      const s = pkt.params.itemstates.find(i => i.name === 'minecraft:shield')
      if (s) wire.setShieldId(s.runtime_id)
    }
    if (!serverbound && pkt.name === 'item_registry') {
      const s = pkt.params.itemstates.find(i => i.name === 'minecraft:shield')
      if (s) wire.setShieldId(s.runtime_id)
    }
    if (!serverbound && !SERVER_KEPT.has(pkt.name)) continue
    if (serverbound && !MOVEMENT_OUT.has(pkt.name)) continue
    if (!serverbound && pkt.name === 'level_chunk' && pkt.params.cache_enabled && pkt.params.blobs) {
      const list = Array.isArray(pkt.params.blobs) ? pkt.params.blobs : pkt.params.blobs.hashes
      for (const h of list) blobHashes.add(String(hashOf(h)))
    }
    if (!serverbound && pkt.name === 'subchunk' && pkt.params.cache_enabled) {
      const list = pkt.params.entries ?? (pkt.params.blob_id !== undefined ? [{ blob_id: pkt.params.blob_id }] : [])
      for (const item of list) if ('blob_id' in item && item.blob_id !== undefined) blobHashes.add(String(hashOf(item.blob_id)))
    }
    packets.push({ serverbound, ns: e.ns, name: pkt.name, params: pkt.params as Record<string, unknown>, raw: e.bytes })
  }

  const connection = new FakeConnection()
  const clock = new ManualClock()
  const physics = new BedrockPhysicsEngine({ autoJump: true })
  const client = new Client(connection, version, { clock, physics })

  // Preload cached blobs before setup packets
  const cachedBlobs = [...blobHashes].flatMap(h => {
    const payload = loadBlob(h)
    return payload ? [{ hash: BigInt(h), payload }] : []
  })
  if (cachedBlobs.length) connection.receive('client_cache_miss_response', { blobs: cachedBlobs })

  const firstAt = (ns: bigint): number => {
    const i = packets.findIndex(p => p.ns >= ns)
    return i < 0 ? packets.length : i
  }
  const setupEnd = cases[0] ? firstAt(cases[0].start) : packets.length
  for (let i = 0; i < setupEnd; i++) {
    const p = packets[i]!
    if (!p.serverbound) connection.receive(p.name as keyof PacketsIn, p.params)
  }
  connection.emit('spawn')
  client.step()
  connection.sent.length = 0

  let from = setupEnd
  let passed = 0, failed = 0, totalInputs = 0, totalMoves = 0
  const failures: string[] = []
  const f = Math.fround
  const flagged = client.state.globals.version.protocol >= 729

  for (const tc of cases) {
    const startIdx = firstAt(tc.start)
    const endIdx = firstAt(tc.end + 1n)
    const slice = packets.slice(from, Math.max(from, endIdx))
    const startOffset = startIdx - from
    from = Math.max(from, endIdx)

    if (onlyCase && !tc.name.includes(onlyCase)) {
      for (const p of slice) if (!p.serverbound && WORLD_PACKETS.has(p.name)) connection.receive(p.name as keyof PacketsIn, p.params)
      continue
    }

    let started = false
    let checked = 0
    let pendingVanillaMoves: Array<{ raw: Buffer, params: Record<string, unknown> }> = []
    let error: string | undefined

    for (let at = 0; at < slice.length; at++) {
      const pkt = slice[at]!
      if (!pkt.serverbound) {
        connection.receive(pkt.name as keyof PacketsIn, pkt.params)
        continue
      }
      if (at < startOffset) continue
      if (pkt.name === 'move_player') {
        if (started) pendingVanillaMoves.push({ raw: pkt.raw, params: pkt.params })
        continue
      }
      if (pkt.name !== 'player_auth_input') continue

      const position = pkt.params['position'] as { x: number, y: number, z: number }
      const delta = pkt.params['delta'] as { x: number, y: number, z: number }
      const flags = flagsOf(pkt.params['input_data'])
      const tick = BigInt(pkt.params['tick'] as bigint | number)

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
        pendingVanillaMoves = []
        continue
      }

      if (client.state.player.tick !== tick) {
        error = `${tc.name}: input #${checked} tick mismatch: vanilla ${tick}, ours ${client.state.player.tick}`
        break
      }

      applyVanillaInput(client, pkt.params)
      client.step()

      const sent = connection.sent.filter(p => !CHUNK_INFRA.has(p.name))
      connection.sent.length = 0

      const expected: Array<{ name: string, raw: Buffer, params: Record<string, unknown> }> = [
        ...pendingVanillaMoves.map(m => ({ name: 'move_player', ...m })),
        { name: 'player_auth_input', raw: pkt.raw, params: pkt.params }
      ]
      pendingVanillaMoves = []

      if (sent.length !== expected.length || sent.some((p, i) => p.name !== expected[i]?.name)) {
        error = `${tc.name}: tick ${tick} (input #${checked}): packet sequence mismatch: vanilla=[${expected.map(e => e.name).join(', ')}], ours=[${sent.map(s => s.name).join(', ')}]`
        break
      }
      for (let i = 0; i < expected.length; i++) {
        const exp = expected[i]!
        const act = sent[i]!
        const outBytes = wire.write({ name: act.name, params: act.params } as AnyPacket)
        if (!outBytes.equals(exp.raw)) {
          const ours = wire.read(outBytes).params
          error = `${tc.name}: tick ${tick} ${exp.name} differs: ${firstDiff(exp.params, ours) ?? 'same fields, different bytes'}`
          break
        }
        if (exp.name === 'move_player') totalMoves++
        else totalInputs++
      }
      if (error) break
      checked++
    }

    if (error) {
      for (const p of slice) if (!p.serverbound && WORLD_PACKETS.has(p.name)) connection.receive(p.name as keyof PacketsIn, p.params)
      failed++
      failures.push(error)
    } else if (client.problems.length) {
      failed++
      failures.push(`${tc.name}: client problem: ${client.problems.splice(0).map(e => e.message).join('; ')}`)
    } else {
      passed++
    }
  }

  return { build: basename(file, '.proxy.bin'), version, passed, failed, inputs: totalInputs, moves: totalMoves, failures }
}

const args = process.argv.slice(2)
const sessionIdx = args.indexOf('--session')
const sessionDirIdx = args.indexOf('--session-dir')
if (sessionDirIdx >= 0) {
  const dir = args[sessionDirIdx + 1]
  if (!dir || !existsSync(dir)) { console.error(`Missing session directory: ${dir ?? ''}`); process.exit(1) }
  const blobsArg = args.find(a => a.startsWith('--blobs='))?.slice('--blobs='.length)
  const blobsDir = blobsArg ?? join(os.homedir(), 'AppData', 'Local', 'bedrock-observer', 'blobs')
  const files = readdirSync(dir).filter(f => f.endsWith('.proxy.bin')).sort()
  let totalPassed = 0, totalFailed = 0, totalInputs = 0, totalMoves = 0
  for (const file of files) {
    let version: BedrockVersion
    try { version = versionForBuild(file) } catch { continue }
    const s = replaySessionFile(join(dir, file), version, blobsDir)
    if (s.passed + s.failed === 0) continue
    totalPassed += s.passed; totalFailed += s.failed; totalInputs += s.inputs; totalMoves += s.moves
    console.log(`${s.build.padEnd(28)} (${s.version.padEnd(8)})  ${String(s.passed).padStart(3)}/${String(s.passed + s.failed).padEnd(3)}  ${String(s.inputs).padStart(5)} auth + ${String(s.moves).padStart(3)} move  ${s.failed ? `FAIL (${s.failed})` : 'OK'}`)
    for (const line of s.failures.slice(0, 5)) console.log(`    ! ${line}`)
  }
  console.log(`\nTotal: ${totalPassed}/${totalPassed + totalFailed} cases passed, ${totalInputs} auth_input + ${totalMoves} move_player verified byte-for-byte`)
  process.exitCode = totalFailed ? 1 : 0
} else if (sessionIdx >= 0) {
  const file = args[sessionIdx + 1]
  if (!file) { console.error('Usage: --session <prismarine_physics.proxy.bin> [--version=<ver>] [--blobs=<dir>] [--case=<name>]'); process.exit(1) }
  const verArg = args.find(a => a.startsWith('--version='))?.slice('--version='.length) as BedrockVersion | undefined
  const blobsArg = args.find(a => a.startsWith('--blobs='))?.slice('--blobs='.length)
  const caseArg = args.find(a => a.startsWith('--case='))?.slice('--case='.length)
  const version = verArg ?? versionForBuild(basename(file))
  const blobsDir = blobsArg ?? join(os.homedir(), 'AppData', 'Local', 'bedrock-observer', 'blobs')
  const s = replaySessionFile(file, version, blobsDir, caseArg)
  console.log(`${s.build.padEnd(28)} (${s.version.padEnd(8)})  ${s.passed}/${s.passed + s.failed} cases  ${s.inputs} auth_input + ${s.moves} move_player byte-exact  ${s.failed ? `FAIL (${s.failed})` : 'OK'}`)
  for (const line of s.failures.slice(0, 15)) console.log(`    ! ${line}`)
  process.exitCode = s.failed ? 1 : 0
} else {
  const dirArg = args.find(a => a.startsWith('--dir='))
  const dir = dirArg ? dirArg.slice('--dir='.length) : 'E:/github/bedrock-data-tests/test/fixtures/physics'
  const requested = args.filter(a => !a.startsWith('--'))
  if (!existsSync(dir)) { console.error(`Physics fixtures directory not found: ${dir}`); process.exit(1) }
  const available = readdirSync(dir).filter(f => f.endsWith('.bin')).map(f => f.slice(0, -4)).sort()
  const builds = requested.length ? requested : available
  let totalPassed = 0, totalFailed = 0, totalInputs = 0
  for (const build of builds) {
    const file = join(dir, `${build}.bin`)
    if (!existsSync(file)) { console.error(`Missing fixture: ${file}`); continue }
    const summary = replayBfxBuild(file, build)
    totalPassed += summary.passed
    totalFailed += summary.failed
    totalInputs += summary.inputs
    const status = summary.failed === 0 ? 'OK' : `FAIL (${summary.failed})`
    console.log(`${build.padEnd(10)} (${summary.version.padEnd(8)})  ${String(summary.passed).padStart(3)}/${String(summary.passed + summary.failed).padEnd(3)} cases  ${String(summary.inputs).padStart(5)} ticks  ${status}`)
    for (const line of summary.failures.slice(0, 5)) console.log(`    ! ${line}`)
  }
  console.log(`\nTotal: ${totalPassed}/${totalPassed + totalFailed} cases passed, ${totalInputs} player_auth_input ticks verified byte-for-byte`)
  process.exitCode = totalFailed ? 1 : 0
}
