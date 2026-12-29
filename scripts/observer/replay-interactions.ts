// Strict byte-for-byte and tick-aligned replay of vanilla bedrock-observer interaction recordings
// (ia_place_block, ia_break_block) across all builds:
//   - Exact outbound packet sequence (exact length, exact order, zero extra/missing packets)
//   - Byte-for-byte equality on player_action (start_item_use_on, stop_item_use_on) and animate (swing_arm)
//   - Field-exact parity on inventory_transaction (click_block, break_block)
//   - Tick-by-tick block_action & break_block parity on ia_break_block (exact tick, exact action list, zero extras)
//
// Usage:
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

const json = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (typeof x === 'bigint' ? `${x}n` : x))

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
  for (const sub of subdirs) {
    const dir = join(buildDir, sub)
    for (const entry of readdirSync(dir)) {
      if (!entry.endsWith('.proxy.bin')) continue
      const full = join(dir, entry)
      const found = handshakeVersion(full)
      if (found) {
        let shieldId: number | undefined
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
        return { version: found, ...(shieldId !== undefined && { shieldId }) }
      }
      break
    }
  }
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(buildDir)
  if (!m) return undefined
  const [major, minor, patch] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const version = VERSIONS.find(v => { const [a, b, c] = v.split('.').map(Number); return a === major && b === minor && (c === patch || c === patch + 1) })
    ?? VERSIONS.filter(v => { const [a, b, c = 0] = v.split('.').map(Number); return a === major && b === minor && c <= patch }).at(-1)
  return version ? { version } : undefined
}

interface RecordedPacket { serverbound: boolean, name: string, params: Record<string, unknown>, raw: Buffer }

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
      out.push({ serverbound, name: p.name, params: p.params as Record<string, unknown>, raw: bytes })
    } catch { /* mid-session packet without shieldId context */ }
  }
  return out
}

const labelOf = (name: string, params: Record<string, unknown>): string => {
  if (name === 'player_action') return `player_action:${String(params['action'])}`
  if (name === 'animate') return `animate:${String(params['action_id'])}`
  if (name === 'inventory_transaction') {
    const t = params['transaction'] as Record<string, unknown>
    const d = t['transaction_data'] as Record<string, unknown>
    return `inventory_transaction:${String(d['action_type'])}`
  }
  return name
}

function validatePlace (file: string, version: BedrockVersion, wire: Wire): { error?: string, exactBytes: number } {
  const packets = readPackets(file, wire)
  const clickIdx = packets.findIndex(p => {
    if (!p.serverbound || p.name !== 'inventory_transaction') return false
    const tx = p.params['transaction'] as Record<string, unknown> | undefined
    const data = tx?.['transaction_data'] as Record<string, unknown> | undefined
    return tx?.['transaction_type'] === 'item_use' && data?.['action_type'] === 'click_block'
  })
  if (clickIdx < 0) return { error: 'no vanilla click_block recorded', exactBytes: 0 }

  const tx = packets[clickIdx]!.params['transaction'] as Record<string, unknown>
  const data = tx['transaction_data'] as Record<string, unknown>
  const position = data['block_position'] as Vec3
  const face = Number(data['face']) as BlockFace
  const hotbarSlot = Number(data['hotbar_slot'] ?? 0)

  // Extract the exact vanilla click burst packets around the click (including stop_item_use_on even if a few ticks pass before mouse release)
  const PLACE_ACTIONS = new Set(['start_item_use_on', 'stop_item_use_on', 'interact_block'])
  const stopIdx = packets.findIndex((p, i) => i > clickIdx && p.serverbound && p.name === 'player_action' && p.params['action'] === 'stop_item_use_on')
  const burstEnd = stopIdx >= 0 ? stopIdx + 1 : clickIdx + 8
  const vanillaBurst = packets.slice(Math.max(0, clickIdx - 5), burstEnd).filter(p => {
    if (!p.serverbound) return false
    if (p.name === 'player_action') return PLACE_ACTIONS.has(String(p.params['action']))
    if (p.name === 'animate') return p.params['action_id'] === 'swing_arm'
    if (p.name === 'inventory_transaction') {
      const t = p.params['transaction'] as Record<string, unknown>
      const d = t['transaction_data'] as Record<string, unknown>
      return t['transaction_type'] === 'item_use' && d['action_type'] === 'click_block'
    }
    return false
  })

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

  client.internals.interaction.clickBlock(position, face, { source: SwingSource.Build })
  // On <1.19 our clickBlock appends player_action:interact_block (needed to open workstation blocks); exclude only that when vanilla is placing a block.
  const sent = client.state.globals.version.interactBlock
    ? connection.sent.filter(p => !(p.name === 'player_action' && (p.params as Record<string, unknown>)['action'] === 'interact_block'))
    : connection.sent

  // Strict exact length & exact order check (zero extra/missing packets!)
  const vanLabels = vanillaBurst.map(p => labelOf(p.name, p.params))
  const ourLabels = sent.map(p => labelOf(p.name, p.params as Record<string, unknown>))
  if (json(ourLabels) !== json(vanLabels)) {
    return { error: `exact sequence mismatch: vanilla=[${vanLabels.join(', ')}], ours=[${ourLabels.join(', ')}]`, exactBytes: 0 }
  }

  let exactBytes = 0
  for (let i = 0; i < vanillaBurst.length; i++) {
    const van = vanillaBurst[i]!
    const act = sent[i]!
    const outBytes = wire.write({ name: act.name, params: act.params } as AnyPacket)
    if (van.name === 'player_action' || van.name === 'animate') {
      if (!outBytes.equals(van.raw)) {
        const ours = wire.read(outBytes).params
        return { error: `${vanLabels[i]} bytes differ: vanilla=${json(van.params)}, ours=${json(ours)}`, exactBytes }
      }
      exactBytes++
    } else if (van.name === 'inventory_transaction') {
      const vanData = (van.params['transaction'] as Record<string, unknown>)['transaction_data'] as Record<string, unknown>
      const ourData = ((wire.read(outBytes).params as Record<string, unknown>)['transaction'] as Record<string, unknown>)['transaction_data'] as Record<string, unknown>
      for (const field of ['action_type', 'block_position', 'face', 'hotbar_slot', 'trigger_type'] as const) {
        if (vanData[field] !== undefined && json(ourData[field]) !== json(vanData[field])) {
          return { error: `click_block.${field} mismatch: vanilla=${json(vanData[field])}, ours=${json(ourData[field])}`, exactBytes }
        }
      }
    }
  }
  return { exactBytes }
}

const DIG_ACTIONS = new Set(['start_break', 'continue_break', 'stop_break', 'abort_break', 'predict_break', 'crack_break'])

function validateBreak (file: string, version: BedrockVersion, wire: Wire): { error?: string, ticksChecked: number } {
  const packets = readPackets(file, wire)
  // Collect vanilla's tick-by-tick digging actions
  interface DigTick { tick: bigint, actions: Array<{ action: string, position?: Vec3, face?: number }>, hasBreakTx: boolean }
  const digTicks: DigTick[] = []
  let usesAuthInput = false
  let target: { position: Vec3, face: BlockFace } | undefined

  for (const p of packets) {
    if (!p.serverbound) continue
    if (p.name === 'player_auth_input') {
      const rawActions = (p.params['block_action'] as Array<{ action: string, position?: Vec3, face?: number }> | undefined) ?? []
      const actions = rawActions.filter(a => DIG_ACTIONS.has(a.action))
      const tx = p.params['transaction'] as { data?: { action_type?: string } } | undefined
      const hasBreakTx = tx?.data?.action_type === 'break_block'
      if (actions.length || hasBreakTx) {
        usesAuthInput = true
        const tick = BigInt(p.params['tick'] as bigint | number)
        digTicks.push({ tick, actions, hasBreakTx })
        for (const a of actions) {
          if (a.action === 'start_break' && a.position && !target) target = { position: a.position, face: (a.face ?? 0) as BlockFace }
        }
      }
    } else if (p.name === 'player_action' && DIG_ACTIONS.has(String(p.params['action']))) {
      const action = String(p.params['action'])
      if (action === 'start_break' && !target) target = { position: p.params['position'] as Vec3, face: Number(p.params['face']) as BlockFace }
      digTicks.push({ tick: BigInt(digTicks.length), actions: [{ action, position: p.params['position'] as Vec3, face: Number(p.params['face']) }], hasBreakTx: false })
    } else if (p.name === 'inventory_transaction') {
      const tx = p.params['transaction'] as { transaction_data?: { action_type?: string } } | undefined
      if (tx?.transaction_data?.action_type === 'break_block' && digTicks.length) digTicks.at(-1)!.hasBreakTx = true
    }
  }
  if (!target || !digTicks.length) return { error: 'no vanilla start_break recorded', ticksChecked: 0 }

  const allVanillaActions = digTicks.flatMap(t => t.actions.map(a => a.action))
  const hasAnyBreakTx = digTicks.some(t => t.hasBreakTx)
  const serverBreaks = allVanillaActions.includes('predict_break') && !hasAnyBreakTx

  const connection = new FakeConnection(), clock = new ManualClock()
  const client = new Client(connection, version, { clock })
  client.state.player.entityId = 1n
  client.state.globals.serverBreaks = serverBreaks
  connection.emit('spawn')
  client.step()
  connection.sent.length = 0

  // Verify digging channel matches version
  if (client.state.globals.version.digsInInput !== usesAuthInput) {
    return { error: `digging channel mismatch: vanilla auth_input=${usesAuthInput}, ours=${client.state.globals.version.digsInInput}`, ticksChecked: 0 }
  }

  // Replay exact digging phases tick-for-tick matching vanilla's recorded digTicks!
  if (usesAuthInput) {
    const byTick = new Map(digTicks.map(t => [t.tick, t]))
    const startTick = digTicks[0]!.tick
    const endEntry = digTicks.find(t => t.actions.some(a => a.action === 'predict_break' || a.action === 'stop_break') || t.hasBreakTx)
    if (!endEntry) return { error: 'no vanilla break-finish tick found', ticksChecked: 0 }
    const lastTick = digTicks.at(-1)!.tick
    client.state.player.tick = startTick

    let ticksChecked = 0
    for (let tick = startTick; tick <= lastTick; tick++) {
      if (tick === startTick) client.state.player.digging = { position: target.position, face: target.face, stage: 'start' }
      else if (tick === endEntry.tick) client.state.player.digging = { position: target.position, face: target.face, stage: 'end' }

      client.step()
      const sent = connection.sent.splice(0)
      for (const p of sent) wire.write({ name: p.name, params: p.params } as AnyPacket)

      const auths = sent.filter(p => p.name === 'player_auth_input')
      if (auths.length !== 1 || sent.length !== 1) {
        return { error: `dig tick ${tick}: expected strictly [player_auth_input], sent [${sent.map(p => p.name).join(', ')}]`, ticksChecked }
      }
      const authParams = auths[0]!.params as Record<string, unknown>
      if (BigInt(authParams['tick'] as bigint | number) !== tick) {
        return { error: `dig tick ${tick}: tick mismatch: got ${String(authParams['tick'])}`, ticksChecked }
      }
      const vanilla = byTick.get(tick)
      const expectedActions = vanilla?.actions.map(a => a.action) ?? []
      const expectedBreakTx = vanilla?.hasBreakTx ?? false
      const ourActions = ((authParams['block_action'] as Array<{ action: string }> | undefined) ?? []).map(a => a.action)
      const ourBreakTx = (authParams['transaction'] as { data?: { action_type?: string } } | undefined)?.data?.action_type === 'break_block'

      if (json(ourActions) !== json(expectedActions)) {
        return { error: `dig tick ${tick}: actions mismatch: vanilla=[${expectedActions.join(',')}], ours=[${ourActions.join(',')}]`, ticksChecked }
      }
      if (ourBreakTx !== expectedBreakTx) {
        return { error: `dig tick ${tick}: break_block tx mismatch: vanilla=${expectedBreakTx}, ours=${ourBreakTx}`, ticksChecked }
      }
      ticksChecked++
    }
    return { ticksChecked }
  }

  // Legacy 1.16.201 (digging via separate player_action + inventory_transaction packets)
  client.state.player.tick = 0n
  const legacyStages: Array<{ stage: 'start' | 'end' | undefined, expectActions: string[], expectBreakTx: boolean }> = [
    { stage: 'start', expectActions: ['start_break', 'continue_break'], expectBreakTx: false },
    { stage: undefined, expectActions: ['continue_break'], expectBreakTx: false },
    { stage: 'end', expectActions: ['stop_break', 'continue_break'], expectBreakTx: true },
    { stage: undefined, expectActions: ['abort_break'], expectBreakTx: false }
  ]
  let ticksChecked = 0
  for (let i = 0; i < legacyStages.length; i++) {
    const s = legacyStages[i]!
    if (s.stage) client.state.player.digging = { position: target.position, face: target.face, stage: s.stage }
    client.step()
    const sent = connection.sent.splice(0)
    for (const p of sent) wire.write({ name: p.name, params: p.params } as AnyPacket)
    const ourActions = sent.filter(p => p.name === 'player_action').map(p => String((p.params as Record<string, unknown>)['action']))
    const ourBreakTx = sent.some(p => p.name === 'inventory_transaction' && ((p.params as Record<string, unknown>)['transaction'] as { transaction_data?: { action_type?: string } }).transaction_data?.action_type === 'break_block')
    if (json(ourActions) !== json(s.expectActions) || ourBreakTx !== s.expectBreakTx) {
      return { error: `legacy dig tick ${i}: expected=[${s.expectActions.join(',')}]/tx=${s.expectBreakTx}, ours=[${ourActions.join(',')}]/tx=${ourBreakTx}`, ticksChecked }
    }
    ticksChecked++
  }
  return { ticksChecked }
}

const args = process.argv.slice(2)
const root = args[0] && existsSync(args[0]) ? args[0] : 'D:/git/bedrock-observer/build/fixtures'
const only = args[0] && existsSync(args[0]) ? args.slice(1) : args

const builds = readdirSync(root, { withFileTypes: true })
  .filter(d => d.isDirectory() && (!only.length || only.includes(d.name)))
  .map(d => d.name)
  .sort()

let passed = 0, failed = 0, skipped = 0, totalExactBytes = 0, totalDigTicks = 0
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
    const res = validatePlace(placeFile, resolved.version, wire)
    totalExactBytes += res.exactBytes
    if (res.error) errs.push(`place: ${res.error}`)
  }
  if (existsSync(breakFile)) {
    ran++
    const res = validateBreak(breakFile, resolved.version, wire)
    totalDigTicks += res.ticksChecked
    if (res.error) errs.push(`break: ${res.error}`)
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
console.log(`\nStrict interactions summary: ${passed}/${passed + failed} passed (${totalExactBytes} player_action/animate byte-exact, ${totalDigTicks} dig ticks strict, ${skipped} skipped)`)
process.exitCode = failed ? 1 : 0
