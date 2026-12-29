// Walks where the page has clicked, and tells it the way.
import prismarineBlock, { type BlockClass } from 'prismarine-block'
import type { Client } from '../../src/index.ts'
import { runtimeIdAt } from '../../src/state/index.ts'
import type { Vec, WalkOptions } from '../shared/messages.ts'
import type { Tell } from './feed.ts'

/** So far under a place may be the floor that is meant. */
const DOWN = 16
/** What it builds with. */
const BLOCKS = /^(dirt|stone|cobblestone|netherrack|(.*_)?planks)$/

export class Walks {
  private readonly client: Client
  private readonly tell: Tell
  private readonly Block: BlockClass
  private readonly stopListening: () => void
  private going: AbortController | undefined

  constructor (client: Client, tell: Tell) {
    this.client = client
    this.tell = tell
    this.Block = prismarineBlock(client.state.world.registry)
    this.stopListening = client.events.on('pathChange', ({ path, isComplete }) => { tell('route', { path: path.map(({ x, y, z }) => ({ x, y, z })), complete: isComplete }) })
  }

  close (): void {
    this.stop()
    this.stopListening()
  }

  stop (): void { this.going?.abort() }

  /** To the block that was clicked: on it, or in it when nothing stands there; `face` is the way out of the side that was clicked. */
  async go (block: Vec, face: Vec, options: WalkOptions): Promise<void> {
    this.stop()
    const going = this.going = new AbortController(), to = this.floorOf(this.stops(block) ? { x: block.x + face.x, y: block.y + face.y, z: block.z + face.z } : block)
    this.tell('walk', { state: 'going', to })
    try {
      await this.client.player.goto(to, { ...options, build: options.build ? BLOCKS : undefined, signal: going.signal })
      if (this.going === going) this.tell('walk', { state: 'there', to })
    } catch (error) {
      if (this.going === going) this.tell('walk', { state: going.signal.aborted ? 'stopped' : 'failed', to, message: (error as Error).message })
    }
  }

  private stops (at: Vec): boolean {
    const id = runtimeIdAt(this.client.state.world, at)
    return id !== undefined && !!this.Block.fromStateId(id, 0).shapes?.length
  }

  /** Who clicks on a wall means the ground before it. */
  private floorOf (at: Vec): Vec {
    for (let down = 0; down < DOWN; down++) if (this.stops({ ...at, y: at.y - down - 1 })) return { ...at, y: at.y - down }
    return at
  }
}
