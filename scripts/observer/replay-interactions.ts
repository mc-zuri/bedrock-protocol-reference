// Replays real vanilla bedrock-observer interaction recordings (ia_place_block, ia_break_block) across builds
// and validates that our Client produces matching outbound packets (player_action, animate, inventory_transaction, player_auth_input.block_action).
//   node scripts/observer/replay-interactions.ts [fixturesDir] [build...]
import { closeSync, existsSync, openSync, readdirSync, readSync } from 'node:fs'
import { join } from 'node:path'
import { Client } from '../../src/client/client.ts'
import { ManualClock } from '../../src/client/clock.ts'
import { SwingSource } from '../../src/protocol/codecs/animate.ts'
import type { BlockFace } from '../../src/protocol/enums.ts'
import type { PacketsIn, Vec3 } from '../../src/protocol/packets.ts'
import { schemaOf } from '../../src/protocol/schema.ts'
import { VERSIONS, type BedrockVersion } from '../../src/protocol/versions.ts'
import { Wire, type AnyPacket } from '../../src/protocol/wire.ts'
import { FakeConnection } from '../../test/support/fake-connection.ts'
import { recording } from '../../test/support/recording.ts'

const varint = (from: Buffer, start: number): [number, number] => {
  let value = 0, end = start, byte: number
  do { byte = from.readUInt8(end); value += (byte & 0x7f) * 2 ** (7 * (end++ - start)) } while (byte >= 0x80)
  return [value, end]
}

function handshakeVersion (file: string): BedrockVersion | undefined {
  const buffer = Buffer.alloc(4096), open = openSync(file, 'r')
  let start = buffer
  try { start = buffer.subarray(0, readSync(open, buffer)) } finally { closeSync(open) }
  const first = recording(start).find(({ serverbound }) => serverbound)
  if (!first || (first.id !== 1 && first.id !== 193)) return undefined
  const protocol = first.bytes.readInt32BE(varint(first.bytes, 0)[1])
  const last = VERSIONS.findLast(v => schemaOf(v).protocol <= protocol)
  const header = start.toString('utf8', 1, 1 + start.readUInt8(0))
  const named = VERSIONS.find(v => v === header)
  return named && schemaOf(named).protocol === protocol ? named : last
}

function resolveBuild (buildDir: string): { version: BedrockVersion, shieldId?: number } | undefined {
  const subdirs = readdirSync(buildDir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name)
  subdirs.sort((a, b) => (a === 'smoke' ? -1 : b === 'smoke' ? 1 : a.localeCompare(b)))
  let version: BedrockVersion | undefined
  let shieldId: number | undefined
  for (const sub of subdirs) {
    const dir = join(buildDir, sub)
    for (const entry of readdirSync(dir)) {
      if (!entry.endsWith('.proxy.bin')) continue
      const full = join(dir, entry)
      const found = handshakeVersion(full)
      if (found) {
        version = found
        const wire = new Wire(found)
        for (const { serverbound, bytes } of recording(full)) {
          if (serverbound) continue
          try {
            const p = wire.read(bytes)
            if (p.name === 'start_game' && 'itemstates' in p.params && Array.isArray(p.params.itemstates)) {
              const s = p.params.itemstates.find(i => i.name === 'minecraft:shield')
              if (s) { shieldId = s.runtime_id; break }
            }
            if (p.name === 'item_registry') {
              const s = p.params.itemstates.find(i => i.name === 'minecraft:shield')
              if (s) { shieldId = s.runtime_id; break }
            }
          } catch { /* ignore */ }
        }
        return { version, ...(shieldId !== undefined && { shieldId }) }
      }
      break
    }
  }
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(buildDir)
  if (!m) return undefined
  const [major, minor, patch] = [Number(m[1]), Number(m[2]), Number(m[3])]
  // Handle builds like 1.20.60.4 -> 1.20.61 and 1.26.50.4 -> 1.26.51
  const exact = VERSIONS.find(v => { const [a, b, c] = v.split('.').map(Number); return a === major && b === minor && (c === patch || c === patch + 1) })
  version = exact ?? VERSIONS.filter(v => { const [a, b, c = 0] = v.split('.').map(Number); return a === major && b === minor && c <= patch }).at(-1)
  return version ? { version } : undefined
}

interface RecordedPacket { serverbound: boolean, name: string, params: Record<string, unknown> }

function readPackets (file: string, wire: Wire): RecordedPacket[] {
  const out: RecordedPacket[] = []
  for (const { serverbound, bytes } of recording(file)) {
    try {
      const p = wire.read(bytes)
      if (p.name === 'start_game' && 'itemstates' in p.params && Array.isArray(p.params.itemstates)) {
        const s = p.params.itemstates.find(i => i.name === 'minecraft:shield')
        if (s) wire.setShieldId(s.runtime_id)
      }
      if (p.name === 'item_registry') {
        const s = p.params.itemstates.find(i => i.name === 'minecraft:shield')
        if (s) wire.setShieldId(s.runtime_id)
      }
      out.push({ serverbound, name: p.name, params: p.params as Record<string, unknown> })
    } catch { /* mid-session packet without shieldId context */ }
  }
  return out
}

function validatePlace (file: string, version: BedrockVersion, wire: Wire): string | undefined {
  const packets = readPackets(file, wire)
  const clickIdx = packets.findIndex(p => {
    if (!p.serverbound || p.name !== 'inventory_transaction') return false
    const tx = p.params['transaction'] as Record<string, unknown> | undefined
    const data = tx?.['transaction_data'] as Record<string, unknown> | undefined
    return tx?.['transaction_type'] === 'item_use' && data?.['action_type'] === 'click_block'
  })
  if (clickIdx < 0) return 'no vanilla click_block recorded'

  const tx = (packets[clickIdx]!.params['transaction'] as Record<string, unknown>)
  const data = tx['transaction_data'] as Record<string, unknown>
  const position = data['block_position'] as Vec3
  const face = Number(data['face']) as BlockFace
  const hotbarSlot = Number(data['hotbar_slot'] ?? 0)
  const vanillaOut = packets.slice(Math.max(0, clickIdx - 5), clickIdx + 8).filter(p => p.serverbound)

  const connection = new FakeConnection(), clock = new ManualClock()
  const client = new Client(connection, version, { clock })
  client.state.player.entityId = 1n
  client.state.player.selected = hotbarSlot as 0
  for (const p of packets.slice(0, clickIdx)) {
    if (!p.serverbound) connection.receive(p.name as keyof PacketsIn, p.params)
  }
  connection.emit('spawn')
  client.step()
  connection.sent.length = 0

  // Trigger our client's block placement click
  client.interaction.clickBlock(position, face, SwingSource.Build)
  const sent = connection.sent

  // Verify every emitted packet serializes cleanly through minecraft-data
  for (const p of sent) wire.write({ name: p.name, params: p.params } as AnyPacket)

  // Compare key sequence against vanilla
  const expectedNames: string[] = []
  if (vanillaOut.some(p => p.name === 'player_action' && p.params['action'] === 'start_item_use_on')) expectedNames.push('player_action:start_item_use_on')
  if (vanillaOut.some(p => p.name === 'animate' && p.params['action_id'] === 'swing_arm')) expectedNames.push('animate:swing_arm')
  expectedNames.push('inventory_transaction:click_block')
  if (vanillaOut.some(p => p.name === 'player_action' && p.params['action'] === 'stop_item_use_on')) expectedNames.push('player_action:stop_item_use_on')

  const ourNames = sent.map(p => {
    if (p.name === 'player_action') return `player_action:${String((p.params as Record<string, unknown>)['action'])}`
    if (p.name === 'animate') return `animate:${String((p.params as Record<string, unknown>)['action_id'])}`
    if (p.name === 'inventory_transaction') {
      const t = (p.params as Record<string, unknown>)['transaction'] as Record<string, unknown>
      const d = t['transaction_data'] as Record<string, unknown>
      return `inventory_transaction:${String(d['action_type'])}`
    }
    return p.name
  })

  // Check animate swing_source & hand parity when present in vanilla
  const vanAnim = vanillaOut.find(p => p.name === 'animate' && p.params['action_id'] === 'swing_arm')
  const ourAnim = sent.find(p => p.name === 'animate')?.params as Record<string, unknown> | undefined
  if (vanAnim && ourAnim) {
    if (vanAnim.params['swing_source'] !== undefined && ourAnim['swing_source'] !== vanAnim.params['swing_source']) {
      return `animate.swing_source mismatch: vanilla=${JSON.stringify(vanAnim.params['swing_source'])}, ours=${JSON.stringify(ourAnim['swing_source'])}`
    }
    if (vanAnim.params['hand'] !== undefined && ourAnim['hand'] !== vanAnim.params['hand']) {
      return `animate.hand mismatch: vanilla=${JSON.stringify(vanAnim.params['hand'])}, ours=${JSON.stringify(ourAnim['hand'])}`
    }
  }

  // Check start_item_use_on position, result_position, face
  const vanStart = vanillaOut.find(p => p.name === 'player_action' && p.params['action'] === 'start_item_use_on')
  const ourStart = sent.find(p => p.name === 'player_action' && (p.params as Record<string, unknown>)['action'] === 'start_item_use_on')?.params as Record<string, unknown> | undefined
  if (vanStart && ourStart) {
    if (JSON.stringify(ourStart['position']) !== JSON.stringify(vanStart.params['position'])) {
      return `start_item_use_on.position mismatch: vanilla=${JSON.stringify(vanStart.params['position'])}, ours=${JSON.stringify(ourStart['position'])}`
    }
    if (JSON.stringify(ourStart['result_position']) !== JSON.stringify(vanStart.params['result_position'])) {
      return `start_item_use_on.result_position mismatch: vanilla=${JSON.stringify(vanStart.params['result_position'])}, ours=${JSON.stringify(ourStart['result_position'])}`
    }
    if (ourStart['face'] !== vanStart.params['face']) {
      return `start_item_use_on.face mismatch: vanilla=${String(vanStart.params['face'])}, ours=${String(ourStart['face'])}`
    }
  }

  // Check our sequence contains all expected vanilla steps in order
  let cursor = 0
  for (const step of expectedNames) {
    const idx = ourNames.indexOf(step, cursor)
    if (idx < 0) return `sequence mismatch: vanilla=[${expectedNames.join(', ')}], ours=[${ourNames.join(', ')}]`
    cursor = idx + 1
  }
  return undefined
}

function validateBreak (file: string, version: BedrockVersion, wire: Wire): string | undefined {
  const packets = readPackets(file, wire)
  // Find vanilla start_break (either in player_auth_input.block_action or in player_action on 1.16.201)
  let target: { position: Vec3, face: BlockFace } | undefined
  const vanillaActions = new Set<string>()
  let usesAuthInput = false
  let hasBreakTx = false

  for (const p of packets) {
    if (!p.serverbound) continue
    if (p.name === 'player_auth_input') {
      const actions = p.params['block_action'] as Array<{ action: string, position?: Vec3, face?: number }> | undefined
      if (actions?.length) {
        usesAuthInput = true
        for (const a of actions) {
          vanillaActions.add(a.action)
          if (a.action === 'start_break' && a.position && !target) {
            target = { position: a.position, face: (a.face ?? 0) as BlockFace }
          }
        }
      }
      const tx = p.params['transaction'] as { data?: { action_type?: string } } | undefined
      if (tx?.data?.action_type === 'break_block') hasBreakTx = true
    } else if (p.name === 'player_action') {
      const action = String(p.params['action'])
      if (['start_break', 'continue_break', 'stop_break', 'abort_break', 'predict_break', 'crack_break'].includes(action)) {
        vanillaActions.add(action)
        if (action === 'start_break' && !target) {
          target = { position: p.params['position'] as Vec3, face: Number(p.params['face']) as BlockFace }
        }
      }
    } else if (p.name === 'inventory_transaction') {
      const tx = p.params['transaction'] as { transaction_data?: { action_type?: string } } | undefined
      if (tx?.transaction_data?.action_type === 'break_block') hasBreakTx = true
    }
  }
  if (!target) return 'no vanilla start_break recorded'

  const serverBreaks = vanillaActions.has('predict_break') && !hasBreakTx
  const connection = new FakeConnection(), clock = new ManualClock()
  const client = new Client(connection, version, { clock })
  client.state.player.entityId = 1n
  client.state.globals.serverBreaks = serverBreaks
  connection.emit('spawn')
  client.step()
  connection.sent.length = 0

  // Drive digging: start -> 2 ticks go on -> end -> 1 tick let go
  client.state.player.digging = { position: target.position, face: target.face, stage: 'start' }
  client.step()
  client.step()
  client.state.player.digging = { position: target.position, face: target.face, stage: 'end' }
  client.step()
  client.step()

  const ourActions = new Set<string>()
  let ourUsesAuthInput = false
  let ourBreakTx = false
  for (const p of connection.sent) {
    wire.write({ name: p.name, params: p.params } as AnyPacket)
    if (p.name === 'player_auth_input') {
      const params = p.params as Record<string, unknown>
      const actions = params['block_action'] as Array<{ action: string }> | undefined
      if (actions?.length) {
        ourUsesAuthInput = true
        for (const a of actions) ourActions.add(a.action)
      }
      const tx = params['transaction'] as { data?: { action_type?: string } } | undefined
      if (tx?.data?.action_type === 'break_block') ourBreakTx = true
    } else if (p.name === 'player_action') {
      ourActions.add(String((p.params as Record<string, unknown>)['action']))
    } else if (p.name === 'inventory_transaction') {
      const tx = (p.params as Record<string, unknown>)['transaction'] as { transaction_data?: { action_type?: string } } | undefined
      if (tx?.transaction_data?.action_type === 'break_block') ourBreakTx = true
    }
  }

  if (ourUsesAuthInput !== usesAuthInput) return `digging channel mismatch: vanilla auth_input=${usesAuthInput}, ours=${ourUsesAuthInput}`
  if (!ourActions.has('start_break')) return 'missing start_break'
  if (serverBreaks && !ourActions.has('predict_break')) return `missing predict_break (ours: ${[...ourActions].join(',')})`
  if (hasBreakTx && !ourBreakTx) return 'missing break_block transaction'
  return undefined
}

const args = process.argv.slice(2)
const root = args[0] && existsSync(args[0]) ? args[0] : 'D:/git/bedrock-observer/build/fixtures'
const only = args[0] && existsSync(args[0]) ? args.slice(1) : args

const builds = readdirSync(root, { withFileTypes: true })
  .filter(d => d.isDirectory() && (!only.length || only.includes(d.name)))
  .map(d => d.name)
  .sort()

let passed = 0, failed = 0, skipped = 0
for (const build of builds) {
  const buildDir = join(root, build)
  const resolved = resolveBuild(buildDir)
  if (!resolved) { skipped++; continue }
  const wire = new Wire(resolved.version)
  if (resolved.shieldId !== undefined) wire.setShieldId(resolved.shieldId)

  const placeFile = join(buildDir, 'interactions', 'ia_place_block.proxy.bin')
  const breakFile = join(buildDir, 'interactions', 'ia_break_block.proxy.bin')
  const errs: string[] = []
  let ran = 0
  if (existsSync(placeFile)) {
    ran++
    const e = validatePlace(placeFile, resolved.version, wire)
    if (e) errs.push(`place: ${e}`)
  }
  if (existsSync(breakFile)) {
    ran++
    const e = validateBreak(breakFile, resolved.version, wire)
    if (e) errs.push(`break: ${e}`)
  }
  if (!ran) { skipped++; continue }
  if (errs.length) {
    failed += errs.length
    passed += ran - errs.length
    console.log(`${build.padEnd(12)} (${resolved.version.padEnd(8)})  FAIL`)
    for (const e of errs) console.log(`    ! ${e}`)
  } else {
    passed += ran
    console.log(`${build.padEnd(12)} (${resolved.version.padEnd(8)})  OK (${ran}/${ran})`)
  }
}
console.log(`\nInteractions summary: ${passed}/${passed + failed} passed (${skipped} builds skipped)`)
process.exitCode = failed ? 1 : 0
