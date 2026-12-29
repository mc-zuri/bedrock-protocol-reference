import type { Client } from '../client.ts'
import { lookedAt, type Hit } from '../crosshair.ts'
import { SwingSource, swingArm } from '../../protocol/codecs/animate.ts'
import type { DigStage } from '../../protocol/codecs/digging.ts'
import { hitSound, playerSound } from '../../protocol/codecs/level_sound_event.ts'
import { digSpeed, swingTicks } from '../../state/dig.ts'
import { blockKey, blockName, runtimeIdAt } from '../../state/world.ts'
import { subtract } from '../look.ts'
import { feet } from './sounds.ts'

/** The time from the end of a block to the start of the next one, in ms. */
const REST = 250
/** The ticks that the server has to say that a block is gone: after them it is still there. */
const ANSWER = 20n
/** The ticks from one sound of the hand on the block to the next: more than 200 ms. */
const SOUND = 5n
/** Who goes faster than this in creative, in blocks a tick, breaks the next block after a way and not after a time. */
const MOVES = 0.5 / 20
/** From here on the input says a swing at nothing: before, a sound did. */
const SAYS_MISSES = 594
/** How far above the feet that sound is. */
const SWING_HEIGHT = 0.9
/** So much of a block is all of it. */
export const WHOLE = 0.99999
/** The first version that breaks a block with the tick that completes it: 1.16.201 does it a tick later. */
export const BREAKS_IN_TICK = 428

/** 0 for grass and torches, which break at once. */
export function breaksAtOnce ({ state: { player, world, globals } }: Client, runtimeId: number): boolean {
  return player.gameMode === 'creative' || globals.registry.blocksByName[blockName(world, runtimeId).replace(/\[.*/, '')]?.hardness === 0
}

/** How much of a block breaks in a tick; for a block that only the server knows, what the server says. */
export function speedAt ({ state }: Client, position: Hit['position']): number {
  const id = runtimeIdAt(state.world, position)
  return (id === undefined ? undefined : digSpeed(state, id)) ?? state.world.breaking.get(blockKey(position)) ?? 0
}

/** What the attack key does: it hits the entity that the player looks at, or breaks blocks while it is held, one after another. */
export function createMining (client: Client): () => void {
  const { state, state: { player, input, globals: { version: { playerSounds, protocol } } } } = client
  /** The block that is broken, what it is, and how much of it was broken before this tick. */
  let target: Hit | undefined, block: number | undefined, broken = 0, done = false
  /** When the arm swung last: it goes on in the same time from block to block. */
  let swings = 0n
  /** The blocks that the client has broken, until the server has had the time to say it, and when the last one was. */
  const gone = new Map<string, { at: Hit['position'], block: number | undefined, since: bigint }>()
  let ended = -Infinity
  let heard = -SOUND
  /** In creative: how far the player has gone since the last block, and where it was. */
  let way = 0, from = player.position
  /** The tick that begins the first block counts, but not the ones that go on to the next: measured on every version from 1.16.210. */
  const early = protocol >= BREAKS_IN_TICK

  const say = (hit: Hit, stage: DigStage, more: { progress?: number, last?: Hit['position'] | undefined } = {}) => { player.digging = { position: hit.position, face: hit.face, stage, ...more } }

  function hits (): void {
    if (!playerSounds.hits || player.tick - heard < SOUND) return
    heard = player.tick
    client.send('level_sound_event', hitSound(target!.position, block!, playerSounds.named))
  }

  function ends (hit: Hit, stage: 'at once' | 'start and end' | 'end', rests: boolean): void {
    say(hit, stage)
    done = true
    gone.set(blockKey(hit.position), { at: hit.position, block: client.world.runtimeIdAt(hit.position), since: player.tick })
    ended = rests ? client.internals.time() : -Infinity
  }

  function start (hit: Hit): void {
    const last = target?.position
    target = hit
    block = client.world.runtimeIdAt(hit.position)
    broken = !last && early ? speedAt(client, hit.position) : 0
    done = false
    way = 0
    from = player.position
    if (breaksAtOnce(client, block!)) { ends(hit, 'at once', true); return }
    hits()
    // the hand does not rest after a block that takes one tick
    if (broken >= WHOLE) ends(hit, 'start and end', false)
    else say(hit, last ? 'next' : 'start', { last })
  }

  /** Whether the next block of creative breaks: 250 ms after the last one, or for who moves after each block of the way. */
  function isDue (): boolean {
    const { x, y, z } = subtract(player.position, from), moved = Math.hypot(x, y, z)
    from = player.position
    if (moved > MOVES) way += moved
    else if (client.internals.time() - ended >= REST) { way = 0; return true }
    if (way <= 1) return false
    way -= Math.trunc(way)
    return true
  }

  function misses (): void {
    const { x, y, z } = player.position
    client.send('animate', swingArm(player.entityId, SwingSource.Attack))
    if (protocol >= SAYS_MISSES) player.missed = true
    else client.send('level_sound_event', playerSound('AttackNoDamage', { x, y: feet(y) + SWING_HEIGHT, z }, -1, playerSounds.named))
  }

  return () => {
    const pressed = input.attackPressed, held = input.attack || pressed
    input.attackPressed = false
    // the server has said what is there now
    for (const [key, { at, block }] of gone) if (client.world.runtimeIdAt(at) !== block) gone.delete(key)
    if (!held && !target) return
    const { tick } = player, rests = client.internals.time() - ended < REST
    for (const [key, { since }] of gone) if (!rests && tick - since >= ANSWER) gone.delete(key)
    const { block: hit, entityId } = held ? lookedAt(state, gone) : {}
    if (pressed && entityId !== undefined) client.internals.interaction.attack(entityId)
    if (pressed && !hit && entityId === undefined && !target) misses()
    if (hit && (!target || tick - swings >= swingTicks(player))) {
      swings = tick
      client.send('animate', swingArm(player.entityId, SwingSource.Mine))
    }
    if (!target) {
      // another way of digging has the hand
      if (hit && !player.digging) start(hit)
      return
    }
    if (!hit) {
      // the tick that lets go does not count
      say(target, 'let go', { progress: done ? 0 : Math.min(1, broken) })
      target = undefined
    } else if (player.gameMode === 'creative') {
      target = hit
      if (isDue()) ends(hit, 'end', true)
      else goesOn(hit)
    } else if (done) {
      if (rests) goesOn(hit)
      else start(hit)
    } else if (blockKey(hit.position) !== blockKey(target.position) || client.world.runtimeIdAt(target.position) !== block) start(hit)
    else {
      hits()
      const speed = speedAt(client, target.position)
      broken = Math.fround(broken + speed)
      if (broken >= WHOLE) ends(target, 'end', speed < WHOLE)
    }
  }

  /** Nothing breaks now: the cracks are already on what comes next. */
  function goesOn (hit: Hit): void {
    if (state.globals.serverBreaks) player.digging = undefined
    else say(hit, 'go on')
  }
}
