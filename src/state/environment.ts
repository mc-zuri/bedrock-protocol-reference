// The time, the weather, the difficulty and the spawn points.
import type { Vec3 } from '../protocol/packets.ts'

export const DIFFICULTIES = ['peaceful', 'easy', 'normal', 'hard'] as const
export type Difficulty = typeof DIFFICULTIES[number]

export interface WorldClock {
  /** The ticks when the server has last said them, all days together. */
  time: number
  /** The player's tick then. */
  at: bigint
  paused: boolean
}

export interface SpawnPoint {
  position: Vec3
  dimension: number
  /** The bed or the anchor that it is of. */
  block?: Vec3
}

export interface EnvironmentState {
  /** By name: until 1.26 there is only the one of the overworld. */
  clocks: Map<string, WorldClock>
  /** The names of the clocks by the ids that newer versions have for them. */
  clockNames: Map<string, string>
  /** Whether time goes on: the game rule. */
  runs: boolean
  /** From 0 to 1. */
  rain: number
  thunder: number
  difficulty: Difficulty
  /** Where the player comes back. */
  spawn?: SpawnPoint | undefined
  /** Where who has no point of its own comes back. */
  worldSpawn?: SpawnPoint | undefined
}

export const OVERWORLD = 'overworld'

export const createEnvironment = (): EnvironmentState => ({ clocks: new Map(), clockNames: new Map(), runs: true, rain: 0, thunder: 0, difficulty: 'easy' })

/** What a clock shows in a tick of the player: the server says the time now and then, and the client counts on. */
export function timeOf ({ clocks, runs }: EnvironmentState, tick: bigint, name = OVERWORLD): number | undefined {
  const clock = clocks.get(name)
  return clock && clock.time + (runs && !clock.paused ? Number(tick - clock.at) : 0)
}

/** The game rule changes: what the clocks show stays, and goes on from there or not. */
export function letRun (environment: EnvironmentState, runs: boolean, tick: bigint): void {
  for (const [name, clock] of environment.clocks) environment.clocks.set(name, { ...clock, time: timeOf(environment, tick, name)!, at: tick })
  environment.runs = runs
}
