// What the actions panel asks for: calls of the client's API, one at a time.
import { ActionError, Crew, Structure, type Client, type CraftPlan } from '../../src/index.ts'
import type { Task, TaskResult, Vec } from '../shared/messages.ts'

/** With more of them the page would wait long until all have joined. */
const HELPERS = 3
/** As far as a block can be clicked. */
const REACH = 5
/** Chests so far from the player are its own for a building. */
const AROUND = 16
const CHEST = /^((trapped_)?chest|barrel)$/
const FURNACE = /^(lit_)?(furnace|blast_furnace|smoker)$/

const planned = ({ steps, missing, needsTable, count }: CraftPlan): string => [
  `Makes ${count}${needsTable ? ', at a crafting table' : ''}`,
  ...steps.map(({ recipe: { results: [result] }, times }) => `${times} × ${result?.name}${result && result.count > 1 ? ` (${result.count} each)` : ''}`),
  ...(missing.length ? [`Missing: ${missing.map(({ name, count: lacks }) => `${lacks} ${name}`).join(', ')}`] : [])
].join('\n')

const listed = (structure: Structure): string => {
  const { size: { x, y, z } } = structure
  return [`${x} × ${y} × ${z} blocks. It takes:`, ...structure.materials().map(({ name, count }) => `${count} ${name}`)].join('\n')
}

export class Tasks {
  private readonly client: Client
  private readonly tell: (result: TaskResult) => void
  private running: AbortController | undefined
  private stopEating: (() => void) | undefined
  /** What `build` builds. */
  private structure: Structure | undefined
  /** The scaffold of a building that was stopped, by where it is. */
  private readonly left = new Map<string, Vec[]>()

  private readonly helper: ((name: string, signal: AbortSignal) => Promise<Client>) | undefined

  /** `helper` lets one more player join. */
  constructor (client: Client, tell: (result: TaskResult) => void, helper?: (name: string, signal: AbortSignal) => Promise<Client>) {
    this.client = client
    this.helper = helper
    this.tell = tell
  }

  cancel (): void { this.running?.abort() }

  open (name: string, file: Uint8Array): void {
    this.structure = Structure.read(file)
    this.tell({ task: name, state: 'done', text: listed(this.structure) })
  }

  eatWhenHungry (on: boolean): void {
    this.stopEating?.()
    this.stopEating = on ? this.client.player.eatWhenHungry() : undefined
  }

  async run (asked: Task): Promise<void> {
    const task = 'item' in asked ? `${asked.do} ${asked.item}` : asked.do === 'follow' ? `follow ${asked.entity}` : asked.do
    if (this.running) return
    const { signal } = this.running = new AbortController()
    this.tell({ task, state: 'running' })
    try {
      this.tell({ task, state: 'done', text: await this.does(asked, signal) })
    } catch (error) {
      this.tell({ task, state: 'failed', text: (error as Error).message, ...(error instanceof ActionError && { code: error.code }) })
    } finally { this.running = undefined }
  }

  private async does (task: Task, signal: AbortSignal): Promise<string> {
    const { client, client: { player, recipes, world } } = this
    switch (task.do) {
      case 'plan': return planned(recipes.plan(task.item, task.count))
      case 'craft': return `Made ${await player.craft(task.item, task.count, { signal })}`
      case 'smelt': {
        const furnace = world.findBlock(FURNACE, { distance: REACH })
        if (!furnace) throw new ActionError('not_possible', 'No furnace is within reach')
        const screen = await client.openBlock(furnace.position, 'furnace', { signal })
        try {
          const { item } = await screen.smelt({ item: task.item, fuel: task.fuel || undefined, count: task.count, signal })
          return `Got ${item.count} ${item.name}`
        } finally { await screen.close() }
      }
      case 'equip': await player.equip(task.item, task.to, { signal }); return `It is in ${task.to}`
      case 'toss': await player.toss(task.item, task.count || undefined, { signal }); return 'Thrown away'
      case 'dig': await player.dig({ x: task.x, y: task.y, z: task.z }, { signal }); return 'The block is gone'
      case 'goto': await player.goto({ x: task.x, y: task.y, z: task.z }, { signal }); return 'The player is there'
      case 'follow': {
        const found = client.entities.nearest(task.entity)
        if (!found) throw new ActionError('not_possible', `No ${task.entity} is near`)
        await player.follow(found.id, { openDoors: true, signal })
        return `The ${task.entity} is gone`
      }
      case 'copy':
        this.structure = world.copy(task, { x: task.toX, y: task.toY, z: task.toZ })
        return listed(this.structure)
      case 'build': return this.build(task, signal)
      case 'consume': await player.consume({ signal }); return 'Used up'
    }
  }

  private async build ({ x, y, z, turns, mirror, chests, helpers }: Extract<Task, { do: 'build' }>, signal: AbortSignal): Promise<string> {
    const { client, client: { world, events }, structure, helper } = this, key = `${x} ${y} ${z} ${turns} ${mirror}`
    if (!structure) throw new ActionError('not_possible', 'Copy something first, or open a file')
    const more = Math.min(HELPERS, Math.max(0, helpers))
    if (more && !helper) throw new ActionError('not_possible', 'Others join only without an account, and not a server that is saved')
    const others: Client[] = []
    const stop = events.on('buildProgress', ({ done, total, scaffold }) => {
      this.left.set(key, scaffold)
      this.tell({ task: 'build', state: 'running', text: `${done} of ${total}` })
    })
    try {
      for (let i = 1; i <= more; i++) others.push(await helper!(`Helper${i}`, signal))
      const { placed, skipped, left, lost } = await new Crew([client, ...others]).build(structure, {
        at: { x, y, z }, turns: (turns & 3) as 0, mirror, signal, left: this.left.get(key) ?? [],
        ...chests && { chests: world.findBlocks(CHEST, { distance: AROUND, count: 64 }).map(({ position }) => position) }
      })
      return [`Placed ${placed} blocks`, ...skipped.map(({ block, position, why }) => `Not ${block} at ${position.x} ${position.y} ${position.z}: ${why}`), ...left.length ? [`${left.length} blocks of the scaffold are left`] : [], ...lost.map(({ error }) => `One has left: ${(error as Error).message}`)].join('\n')
    } finally {
      stop()
      for (const other of others) other.disconnect()
    }
  }
}
