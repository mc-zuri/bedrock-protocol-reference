// Tells the page what the client has: its world, and after each tick what has changed.
import { eyesOf } from '../../src/client/crosshair.ts'
import { BlockLayer, type Dimension, type Client, type Entity, type Vec3 } from '../../src/index.ts'
import { columnKey, runtimeIdAt } from '../../src/state/index.ts'
import type { EntityView, Pose, ToPage } from '../shared/messages.ts'
import { Surroundings } from './surroundings.ts'

/** Columns in a tick: more of them would make the tick late. */
const COLUMNS = 3
/** The numbers of states stay under this; a hash hardly ever does. */
const STATES = 1 << 20

export type Tell = <N extends keyof ToPage>(name: N, ...args: Parameters<ToPage[N]>) => void
type Column = { toJson: () => string }

export class Feed {
  private readonly client: Client
  private readonly tell: Tell
  /** Columns that the page has yet to get. */
  private readonly due = new Map<string, { x: number, z: number }>()
  private readonly entities = new Map<string, string>()
  private readonly stops: Array<() => void>
  private readonly surroundings: Surroundings
  private dimension: Dimension
  private corrections = 0
  private problems = 0
  private turn = 0
  private look: { yaw: number, pitch: number }

  constructor (client: Client, tell: Tell) {
    this.client = client
    this.tell = tell
    this.dimension = client.state.world.dimension
    this.look = { ...client.state.player.rotation }
    this.surroundings = new Surroundings(client, tell)
    const { events } = client
    this.stops = [
      events.on('columnLoad', at => {
        this.due.set(columnKey(at.x, at.z), at)
        this.surroundings.changed(({ x, z }) => x === at.x && z === at.z)
      }),
      events.on('columnRemove', at => {
        this.due.delete(columnKey(at.x, at.z))
        tell('columnGone', at)
      }),
      events.on('blockChange', ({ position }) => { this.block(position) }),
      events.on('moveCorrection', () => {
        this.corrections++
        this.health()
      })
    ]
    let on = true
    this.stops.push(() => { on = false })
    client.addSystem(() => { if (on) this.tick() })
    this.all()
  }

  stop (): void { for (const stop of this.stops) stop() }

  /** Everything again, for a page that has come. */
  all (): void {
    const { world } = this.client.state, stone = world.registry.blocksByName['stone']?.defaultState ?? 0
    this.tell('world', { version: this.client.version, hashes: stone < 0 || stone > STATES, dimension: this.dimension })
    for (const { x, z } of world.columns.values()) this.due.set(columnKey(x, z), { x, z })
    this.entities.clear()
    this.surroundings.forget()
    this.tell('turned', { ...this.look, turn: this.turn })
    this.health()
  }

  /** The page has turned the player, unless something else has done so since. */
  turned ({ yaw, pitch, turn }: { yaw: number, pitch: number, turn: number }): void {
    if (turn !== this.turn) return
    this.client.input.look(pitch, yaw)
    this.look = { ...this.client.state.player.rotation }
  }

  private health (): void {
    this.problems = this.client.problems.length
    this.tell('health', { corrections: this.corrections, problems: this.client.problems.map(({ message }) => message) })
  }

  private block (position: Vec3): void {
    this.surroundings.changed(({ x, y, z }) => x === position.x >> 4 && y === position.y >> 4 && z === position.z >> 4)
    const { world } = this.client.state
    this.tell('block', { ...position }, [BlockLayer.Normal, BlockLayer.Liquid].map(layer => runtimeIdAt(world, position, layer)))
  }

  private tick (): void {
    const { state, problems } = this.client
    if (state.world.dimension !== this.dimension) {
      this.dimension = state.world.dimension
      this.due.clear()
      this.all()
    }
    const { yaw, pitch } = state.player.rotation
    if (yaw !== this.look.yaw || pitch !== this.look.pitch) {
      this.look = { yaw, pitch }
      this.tell('turned', { yaw, pitch, turn: ++this.turn })
    }
    this.tell('pose', this.pose())
    this.columns()
    this.surroundings.tick()
    this.moveEntities()
    if (problems.length !== this.problems) this.health()
  }

  private pose (): Pose {
    const { state, state: { player, input: { held } }, player: { position } } = this.client
    return {
      tick: Number(player.tick),
      position,
      eyes: eyesOf(state).y - position.y,
      yaw: player.rotation.yaw,
      pitch: player.rotation.pitch,
      sneaking: held.sneak,
      sprinting: player.flags.sprinting,
      onGround: player.onGround
    }
  }

  /** The nearest ones first. */
  private columns (): void {
    if (!this.due.size) return
    const { state: { world }, player: { position } } = this.client
    const far = ({ x, z }: { x: number, z: number }) => Math.hypot(x * 16 + 8 - position.x, z * 16 + 8 - position.z)
    for (const at of [...this.due.values()].sort((a, b) => far(a) - far(b)).slice(0, COLUMNS)) {
      const key = columnKey(at.x, at.z), column = world.columns.get(key)
      this.due.delete(key)
      if (column) this.tell('column', { ...at, blocks: (column as unknown as Column).toJson() })
    }
  }

  private moveEntities (): void {
    const changed: EntityView[] = [], gone = new Set(this.entities.keys())
    for (const [id, entity] of this.client.state.entities) {
      const view = viewOf(id, entity), text = JSON.stringify(view)
      gone.delete(view.id)
      if (this.entities.get(view.id) === text) continue
      this.entities.set(view.id, text)
      changed.push(view)
    }
    for (const id of gone) this.entities.delete(id)
    if (changed.length || gone.size) this.tell('entities', changed, [...gone])
  }
}

function viewOf (id: bigint, { type, metadata, item, position: { x, y, z }, rotation: { yaw, headYaw, pitch } }: Entity): EntityView {
  const name = metadata.get('nametag')
  return { id: String(id), type, ...(typeof name === 'string' && name && { name }), ...(item && { item: item.name }), position: { x, y, z }, yaw, headYaw, pitch }
}
