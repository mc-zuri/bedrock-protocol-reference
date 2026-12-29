// What the actions panel asks for: calls of the client's API, one at a time.
import { ActionError, type Client, type CraftPlan } from '../../src/index.ts'
import type { Task, TaskResult } from '../shared/messages.ts'

/** As far as a block can be clicked. */
const REACH = 5
const FURNACE = /^(lit_)?(furnace|blast_furnace|smoker)$/

const planned = ({ steps, missing, needsTable, count }: CraftPlan): string => [
  `Makes ${count}${needsTable ? ', at a crafting table' : ''}`,
  ...steps.map(({ recipe: { results: [result] }, times }) => `${times} × ${result?.name}${result && result.count > 1 ? ` (${result.count} each)` : ''}`),
  ...(missing.length ? [`Missing: ${missing.map(({ name, count: lacks }) => `${lacks} ${name}`).join(', ')}`] : [])
].join('\n')

export class Tasks {
  private readonly client: Client
  private readonly tell: (result: TaskResult) => void
  private running: AbortController | undefined
  private stopEating: (() => void) | undefined

  constructor (client: Client, tell: (result: TaskResult) => void) {
    this.client = client
    this.tell = tell
  }

  cancel (): void { this.running?.abort() }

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
      case 'consume': await player.consume({ signal }); return 'Used up'
    }
  }
}
