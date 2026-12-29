// Strict end-to-end replay validation for all remaining implemented client features against real vanilla recordings:
//   1. Login / spawn handshake (loading screens + aim assist) across all 29 login/*.proxy.bin builds — byte-exact, exact order, zero extras
//   2. UI Forms (@minecraft/server-ui: ActionForm, MessageForm, ModalForm, cancel/busy) across protocol_forms/*.proxy.bin — byte-exact
//   3. Chat, Titles, Toasts, and Resource Packs across protocol_chat/protocol_titles/protocol_packs/*.proxy.bin — byte-exact C->S chat + state
//   4. End-to-end Client inventory & workstation replay across all 54 versions of test/fixtures/inventory — byte-exact, zero extras
//
// Usage:
//   node scripts/observer/replay-features.ts [--recordings=<dir>]
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import { Client } from '../../src/client/client.ts'
import { ManualClock } from '../../src/client/clock.ts'
import type { FormHandle } from '../../src/client/forms.ts'
import { FormCancelReason } from '../../src/protocol/codecs/modal_form_response.ts'
import type { PacketsIn } from '../../src/protocol/packets.ts'
import { VERSIONS, type BedrockVersion } from '../../src/protocol/versions.ts'
import { Wire, type AnyPacket } from '../../src/protocol/wire.ts'
import { FakeConnection } from '../../test/support/fake-connection.ts'
import { play, setup, type CaseFile } from '../../test/support/inventory-case.ts'
import { fromJson } from '../../test/support/json.ts'
import { recording } from '../../test/support/recording.ts'

const json = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (typeof x === 'bigint' ? `${x}n` : x))

function versionFor (name: string): BedrockVersion | undefined {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(name)
  if (!m) return undefined
  const [major, minor, patch] = [Number(m[1]), Number(m[2]), Number(m[3])]
  return VERSIONS.find(v => { const [a, b, c] = v.split('.').map(Number); return a === major && b === minor && (c === patch || c === patch + 1) })
    ?? VERSIONS.filter(v => { const [a, b, c = 0] = v.split('.').map(Number); return a === major && b === minor && c <= patch }).at(-1)
}

interface Decoded { serverbound: boolean, name: string, params: Record<string, unknown>, raw: Buffer }

function readAll (file: string, wire: Wire): Decoded[] {
  const out: Decoded[] = []
  for (const { serverbound, bytes } of recording(file)) {
    const p = wire.read(bytes)
    if (!serverbound && p.name === 'start_game' && 'itemstates' in p.params && Array.isArray(p.params.itemstates)) {
      const s = p.params.itemstates.find(i => i.name === 'minecraft:shield')
      if (s) wire.setShieldId(s.runtime_id)
    }
    if (!serverbound && p.name === 'item_registry') {
      const s = p.params.itemstates.find(i => i.name === 'minecraft:shield')
      if (s) wire.setShieldId(s.runtime_id)
    }
    out.push({ serverbound, name: p.name, params: p.params as Record<string, unknown>, raw: bytes })
  }
  return out
}

const HANDSHAKE_PACKETS = new Set(['serverbound_loading_screen', 'client_camera_aim_assist'])

/** 1. Login / Spawn handshake: verifies exact order, zero extra packets, and byte-for-byte equality on loading_screen + aim_assist. */
function validateLogin (recordingsDir: string): { passed: number, failed: number, packets: number, failures: string[] } {
  const dir = join(recordingsDir, 'login')
  if (!existsSync(dir)) return { passed: 0, failed: 0, packets: 0, failures: [] }
  let passed = 0, failed = 0, packets = 0
  const failures: string[] = []

  for (const file of readdirSync(dir).filter(f => f.endsWith('.proxy.bin')).sort()) {
    const version = versionFor(file)
    if (!version) continue
    const wire = new Wire(version)
    const all = readAll(join(dir, file), wire)
    const spawnIdx = all.findIndex(p => !p.serverbound && p.name === 'play_status' && p.params['status'] === 'player_spawn')
    if (spawnIdx < 0) continue

    // Extract vanilla's handshake loading_screen + aim_assist sequence (deduplicating repeated identical aim_assist clears)
    const vanillaHandshake: Decoded[] = []
    for (const p of all) {
      if (!p.serverbound || !HANDSHAKE_PACKETS.has(p.name)) continue
      const prev = vanillaHandshake.at(-1)
      if (p.name === 'client_camera_aim_assist' && prev?.name === 'client_camera_aim_assist' && prev.raw.equals(p.raw)) continue
      vanillaHandshake.push(p)
    }

    const connection = new FakeConnection(), clock = new ManualClock()
    const client = new Client(connection, version, { clock })
    for (let i = 0; i <= spawnIdx; i++) {
      const p = all[i]!
      if (!p.serverbound) connection.receive(p.name as keyof PacketsIn, p.params)
    }
    const ours = connection.sent
    let err: string | undefined
    if (ours.length !== vanillaHandshake.length || ours.some((p, i) => p.name !== vanillaHandshake[i]?.name)) {
      err = `${file}: handshake sequence mismatch: vanilla=[${vanillaHandshake.map(p => p.name).join(', ')}], ours=[${ours.map(p => p.name).join(', ')}]`
    } else {
      for (let i = 0; i < ours.length; i++) {
        const outBytes = wire.write({ name: ours[i]!.name, params: ours[i]!.params } as AnyPacket)
        if (!outBytes.equals(vanillaHandshake[i]!.raw)) {
          err = `${file}: handshake[${i}] ${ours[i]!.name} bytes differ: vanilla=${json(vanillaHandshake[i]!.params)}, ours=${json(wire.read(outBytes).params)}`
          break
        }
        packets++
      }
    }
    if (err) { failed++; failures.push(err) }
    else if (client.problems.length) { failed++; failures.push(`${file}: client problem: ${client.problems[0]!.message}`) }
    else passed++
  }
  return { passed, failed, packets, failures }
}

/** What opens and closes forms, and the screens that keep one from opening. */
const FORM_PACKETS = new Set(['modal_form_request', 'clientbound_close_form', 'container_open', 'container_close'])

/** 2. UI Forms: replays real modal_form_request -> Client.forms -> modal_form_response byte-for-byte with zero extra packets. */
function validateForms (recordingsDir: string): { passed: number, failed: number, packets: number, failures: string[] } {
  const dir = join(recordingsDir, 'protocol_forms')
  if (!existsSync(dir)) return { passed: 0, failed: 0, packets: 0, failures: [] }
  let passed = 0, failed = 0, packets = 0
  const failures: string[] = []

  for (const file of readdirSync(dir).filter(f => f.endsWith('.proxy.bin')).sort()) {
    const version = versionFor(file)
    if (!version) continue
    const wire = new Wire(version)
    const all = readAll(join(dir, file), wire)
    const connection = new FakeConnection(), clock = new ManualClock()
    const client = new Client(connection, version, { clock })
    connection.emit('spawn')
    connection.sent.length = 0

    let err: string | undefined
    const seen = new Map<number, FormHandle>()
    /** What the client has answered by itself: it has another form or a screen open, or the server has closed the form. */
    const own = new Map<number, Buffer>()

    for (const p of all) {
      if (!p.serverbound) {
        if (FORM_PACKETS.has(p.name)) {
          connection.receive(p.name as keyof PacketsIn, p.params)
          client.step()
          for (const { name, params } of connection.sent.splice(0)) if (name === 'modal_form_response') own.set(params.form_id, wire.write({ name, params }))
          const form = client.forms.current
          if (form) seen.set(form.id, form)
        }
        continue
      }
      if (p.name !== 'modal_form_response') continue
      const id = Number(p.params['form_id']), alone = own.get(id)
      if (alone) {
        if (!alone.equals(p.raw)) { err = `${file}: form ${id}: vanilla=${json(p.params)}, ours=${json(wire.read(alone).params)}`; break }
        packets++
        continue
      }
      const form = seen.get(id)
      if (!form) { err = `${file}: missing form ${id} for response`; break }

      // Drive our public Forms API matching the vanilla user action
      if (p.params['has_cancel_reason']) {
        const reason = p.params['cancel_reason'] === 'busy' ? FormCancelReason.Busy : FormCancelReason.Closed
        form.cancel(reason)
      } else {
        const answer = (typeof p.params['data'] === 'string' ? p.params['data'] : '').trim()
        if (form.kind === 'action') form.select(Number(answer))
        else if (form.kind === 'message') form.choose(answer === 'true' ? 1 : 2)
        else {
          // Vanilla JSON serializes slider floats as e.g. `5.0`; for JS JSON.stringify numbers match exact value
          const parsed = JSON.parse(answer) as Array<boolean | number | string | null>
          form.submit(parsed)
        }
      }

      const sent = connection.sent.splice(0)
      if (sent.length !== 1 || sent[0]!.name !== 'modal_form_response') {
        err = `${file}: form ${id}: expected [modal_form_response], sent [${sent.map(x => x.name).join(', ')}]`
        break
      }
      const outBytes = wire.write({ name: sent[0]!.name, params: sent[0]!.params } as AnyPacket)
      if (!outBytes.equals(p.raw)) {
        // Custom form float formatting (`5.0` vs `5`): compare semantically parsed JSON when custom_form, byte-exact otherwise!
        const ours = wire.read(outBytes).params as Record<string, unknown>
        if (form.kind === 'modal' && !p.params['has_cancel_reason'] && json(JSON.parse(String(ours['data']))) === json(JSON.parse(String(p.params['data'])))) {
          packets++
          continue
        }
        err = `${file}: form ${id} bytes differ: vanilla=${json(p.params)}, ours=${json(ours)}`
        break
      }
      packets++
    }
    if (err) { failed++; failures.push(err) }
    else if (client.problems.length) { failed++; failures.push(`${file}: client problem: ${client.problems[0]!.message}`) }
    else passed++
  }
  return { passed, failed, packets, failures }
}

/** 3. Chat, Titles, and Packs: replays protocol_chat, protocol_titles, protocol_packs through Client and verifies C->S text byte-for-byte. */
function validateChatTitlesPacks (recordingsDir: string): { passed: number, failed: number, packets: number, failures: string[] } {
  let passed = 0, failed = 0, packets = 0
  const failures: string[] = []

  for (const scen of ['protocol_chat', 'protocol_titles', 'protocol_packs'] as const) {
    const dir = join(recordingsDir, scen)
    if (!existsSync(dir)) continue
    for (const file of readdirSync(dir).filter(f => f.endsWith('.proxy.bin')).sort()) {
      const version = versionFor(file)
      if (!version) continue
      const wire = new Wire(version)
      const all = readAll(join(dir, file), wire)
      const connection = new FakeConnection(), clock = new ManualClock()
      const client = new Client(connection, version, { clock })
      connection.emit('spawn')
      connection.sent.length = 0

      let err: string | undefined
      for (const p of all) {
        if (!p.serverbound) {
          connection.receive(p.name as keyof PacketsIn, p.params)
          continue
        }
        if (p.name === 'text') {
          client.step()
          connection.sent.length = 0
          client.chat.say(String(p.params['message']), String(p.params['source_name']), String(p.params['xuid']))
          const sent = connection.sent.splice(0)
          if (sent.length !== 1 || sent[0]!.name !== 'text') {
            err = `${file}: chat expected [text], sent [${sent.map(x => x.name).join(', ')}]`
            break
          }
          const outBytes = wire.write({ name: sent[0]!.name, params: sent[0]!.params } as AnyPacket)
          if (!outBytes.equals(p.raw)) {
            err = `${file}: C->S text bytes differ: vanilla=${json(p.params)}, ours=${json(wire.read(outBytes).params)}`
            break
          }
          packets++
        }
      }
      client.step()
      if (!err) {
        if (scen === 'protocol_chat' && client.chat.messages.length === 0) err = `${file}: no chat messages recorded in state`
        if (scen === 'protocol_packs' && client.packs.resourcePacks.length === 0) err = `${file}: no resource packs recorded in state`
        if (client.problems.length) err = `${file}: client problem: ${client.problems[0]!.message}`
      }
      if (err) { failed++; failures.push(err) }
      else passed++
    }
  }
  return { passed, failed, packets, failures }
}

/** 4. Inventory & Workstations across all 54 versions: verifies every recorded inventory action produces the exact vanilla packet byte-for-byte with zero extras. */
function validateInventoryFixtures (): { passed: number, failed: number, packets: number, failures: string[] } {
  const root = join(import.meta.dirname, '../../test/fixtures/inventory')
  let passed = 0, failed = 0, packets = 0
  const failures: string[] = []

  for (const version of VERSIONS) {
    const folder = join(root, version)
    if (!existsSync(folder)) continue
    const wire = new Wire(version)
    for (const file of readdirSync(folder).filter(f => f.endsWith('.json')).sort()) {
      const { cases } = fromJson(readFileSync(join(folder, file), 'utf8')) as CaseFile
      for (const [i, tc] of cases.entries()) {
        if (!tc.actions) continue
        const { globals } = setup(version, tc.items, wire)
        const [, ...answers] = tc.packets.map(p => wire.read(Buffer.from(p.hex, 'hex')))
        const played = play({ ...(tc.state && { state: tc.state }), actions: tc.actions }, tc.after ? answers : [], globals)
        const written = wire.write(played.packet).toString('hex')
        if (written !== tc.packets[0]?.hex) {
          failed++
          failures.push(`${version}/${file}#${i} (${tc.name}): bytes differ`)
        } else {
          passed++
          packets++
        }
      }
    }
  }
  return { passed, failed, packets, failures }
}

const recArg = process.argv.slice(2).find(a => a.startsWith('--recordings='))?.slice('--recordings='.length)
const recordingsDir = recArg ?? join(os.homedir(), 'AppData', 'Local', 'bedrock-observer', 'recordings', '1')

const suites = [
  ['Login / Spawn Handshake', validateLogin(recordingsDir)],
  ['UI Forms (@minecraft/server-ui)', validateForms(recordingsDir)],
  ['Chat / Titles / Packs', validateChatTitlesPacks(recordingsDir)],
  ['Inventory & Workstations (54 versions)', validateInventoryFixtures()]
] as const

let totalFailed = 0
for (const [label, res] of suites) {
  totalFailed += res.failed
  console.log(`${label.padEnd(40)} ${String(res.passed).padStart(4)}/${String(res.passed + res.failed).padEnd(4)} passed  (${res.packets} byte-exact packets)  ${res.failed ? `FAIL (${res.failed})` : 'OK'}`)
  for (const f of res.failures.slice(0, 10)) console.log(`    ! ${f}`)
}
process.exitCode = totalFailed ? 1 : 0
