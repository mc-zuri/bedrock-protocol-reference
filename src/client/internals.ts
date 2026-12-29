// What the parts of the client need of each other, and nobody else: it can change at any time.
import type { PhysicsEngine } from '../physics/types.ts'
import type { PacketIn } from '../protocol/wire.ts'
import type { Draft } from '../state/draft.ts'
import type { ClientEvents } from './events.ts'
import type { Interaction } from './interaction.ts'
import type { Screens } from './screens.ts'
import { Turns } from './turns.ts'
import type { WaitQueue } from './waiter.ts'

export class Internals {
  /** What the player does waits here for its turn. */
  readonly turns: Turns
  /** The time in ms. */
  readonly time: () => number
  readonly physics: PhysicsEngine | undefined
  /** Single clicks, as `player` and `pointer` need them. */
  interaction!: Interaction
  screens!: Screens

  // The inner side of what is public: each one puts its own here

  events!: {
    /** A packet of which nothing stays in the state. */
    hears: (packet: PacketIn) => void
    /** Tells what the tick has changed. */
    notify: () => void
    tell: <N extends keyof ClientEvents>(name: N, event: ClientEvents[N]) => void
  }
  input!: {
    runTickHooks: () => void
    /** Detaches from the frames of the clock. */
    dispose: () => void
  }
  pointer!: {
    /** The button of a click goes up in the tick after. */
    lift: () => void
    /** The screen closes when the server knows what is in the hand. */
    finish: () => void
    tellStones: (input: string | undefined, byServer?: boolean) => void
  }
  stacks!: {
    /** The tool in the hand has broken a block. The request for its wear goes with the input. */
    wear: () => Draft | undefined
    /** Takes the answers to what `predict` has done. */
    settle: () => void
  }

  constructor (waiters: WaitQueue, time: () => number, physics: PhysicsEngine | undefined) {
    this.turns = new Turns(waiters)
    this.time = time
    this.physics = physics
  }
}
