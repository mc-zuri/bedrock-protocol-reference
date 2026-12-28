import type { Client } from '../client.ts'
import { lookedAt, type Hit } from '../crosshair.ts'
import { SwingSource, swingArm } from '../../protocol/codecs/animate.ts'
import type { DigStage } from '../../protocol/codecs/digging.ts'
import { hitSound } from '../../protocol/codecs/level_sound_event.ts'
import { blockKey, blockName } from '../../state/world.ts'

/** The time from the end of a block to the start of the next one, in ms. */
const REST = 250
/** The ticks that the server has to say that a block is gone: after them it is still there. */
const ANSWER = 20n
/** The ticks between two swings of the arm. */
const SWING = 4n
/** The ticks from one sound of the hand on the block to the next: more than 200 ms. */
const SOUND = 5n
/** The first version that breaks a block with the tick that completes it: 1.16.201 does it a tick later. */
const BREAKS_IN_TICK = 428

/** 0 for grass and torches, which break at once. */
export function breaksAtOnce ({ state: { player, world, globals } }: Client, runtimeId: number): boolean {
  return player.gameMode === 'creative' || globals.registry.blocksByName[blockName(world, runtimeId).replace(/\[.*/, '')]?.hardness === 0
}

/** What the attack key does: it hits the entity that the player looks at, or breaks blocks while it is held, one after another. */
export function createMining (client: Client): () => void {
  const { state, state: { player, world, input, globals: { version: { playerSounds, protocol } } } } = client
  /** The block that is broken, what it is, and since which tick. */
  let target: Hit | undefined, block: number | undefined, since = 0n
  /** When the arm began to swing: it goes on in the same time from block to block. */
  let swings = 0n
  /** The last block that the client has broken, and when. */
  let gone: { key: string, tick: bigint, time: number } | undefined
  let heard = -SOUND
  const early = protocol < BREAKS_IN_TICK ? 0n : 1n

  const speed = () => world.breaking.get(blockKey(target!.position)) ?? 0
  const say = (hit: Hit, stage: DigStage, more: { progress?: number, last?: Hit['position'] | undefined } = {}) => { player.digging = { position: hit.position, face: hit.face, stage, ...more } }

  function hits (): void {
    if (!playerSounds.hits || player.tick - heard < SOUND) return
    heard = player.tick
    client.send('level_sound_event', hitSound(target!.position, block!, playerSounds.named))
  }

  function start (hit: Hit): void {
    const key = blockKey(hit.position), last = target?.position
    target = hit
    block = client.world.runtimeIdAt(hit.position)
    since = player.tick
    world.breaking.delete(key)
    const atOnce = breaksAtOnce(client, block!)
    say(hit, atOnce ? 'at once' : last ? 'next' : 'start', { last })
    if (atOnce) gone = { key, tick: player.tick, time: client.time() }
    else hits()
  }

  return () => {
    const pressed = input.attackPressed, held = input.attack || pressed
    input.attackPressed = false
    if (!held && !target) return
    const { tick } = player
    const rests = gone !== undefined && client.time() - gone.time < REST
    if (gone && !rests && tick - gone.tick >= ANSWER) gone = undefined
    const { block: hit, entityId } = held ? lookedAt(state, gone?.key) : {}
    if (pressed && entityId !== undefined) client.interaction.attack(entityId)
    if (!target) swings = tick
    if (hit && (tick - swings) % SWING === 0n) client.send('animate', swingArm(player.entityId, SwingSource.Mine))
    if (!target) {
      // another way of digging has the hand
      if (hit && !player.digging) start(hit)
      return
    }
    const done = gone?.key === blockKey(target.position)
    if (!hit) {
      // the tick that lets go does not count
      say(target, 'let go', { progress: done ? 0 : Math.min(1, Number(tick - since - 1n) * speed()) })
      target = undefined
    } else if (done) {
      if (!rests) start(hit)
      else if (state.globals.serverBreaks) player.digging = undefined
      // the cracks are already on what comes next
      else say(hit, 'go on')
    } else if (blockKey(hit.position) !== blockKey(target.position) || client.world.runtimeIdAt(target.position) !== block) start(hit)
    else {
      hits()
      if (!speed() || tick - since < BigInt(Math.ceil(1 / speed())) - early) return
      say(target, 'end')
      // the hand does not rest after a block that takes one tick
      gone = { key: blockKey(target.position), tick, time: speed() < 1 ? client.time() : -Infinity }
    }
  }
}
