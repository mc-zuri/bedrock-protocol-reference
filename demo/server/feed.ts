// Tells the page what the client has: its world, and after each tick what has changed.
import { eyesOf } from '../../src/client/crosshair.ts'
import { BlockLayer, type Dimension, type Client, type Entity, type Vec3 } from '../../src/index.ts'
import { columnKey, runtimeIdAt } from '../../src/state/index.ts'
import { hookOf } from '../../src/client/fishing.ts'
import type { EntityView, ParticleView, Pose, ToPage } from '../shared/messages.ts'
import { Aiming } from './aiming.ts'
import { bodyOf, cloudOf, ownBody } from './bodies.ts'
import { mapOf } from './map.ts'
import { Surroundings } from './surroundings.ts'

/** Columns in a tick: more of them would make the tick late. */
const COLUMNS = 3
/** Effects in a tick. */
const PARTICLES = 50
/** From the feet to the eyes. */
const EYES = 1.62
/** The numbers of states stay under this; a hash hardly ever does. */
const STATES = 1 << 20

export type Tell = <N extends keyof ToPage>(name: N, ...args: Parameters<ToPage[N]>) => void
type Column = { toJson: () => string }

export class Feed {
  private readonly client: Client
  private readonly tell: Tell
  private readonly others: () => string[]
  /** Columns that the page has yet to get. */
  private readonly due = new Map<string, { x: number, z: number }>()
  private readonly maps = new Map<string, { x: number, z: number }>()
  private readonly entities = new Map<string, string>()
  private readonly stops: Array<() => void>
  private particles: ParticleView[] = []
  private readonly surroundings: Surroundings
  private readonly aiming: Aiming
  private dimension: Dimension
  private corrections = 0
  private problems = 0
  private turn = 0
  private look: { yaw: number, pitch: number }

  /** `others` are the problems of a server that runs here. */
  constructor (client: Client, tell: Tell, others: () => string[] = () => []) {
    this.client = client
    this.tell = tell
    this.others = others
    this.dimension = client.state.world.dimension
    this.look = { ...client.state.player.rotation }
    this.surroundings = new Surroundings(client, tell)
    this.aiming = new Aiming(client, tell)
    const { events } = client
    this.stops = [
      events.on('columnLoad', at => {
        this.renew(at)
        this.surroundings.changed(({ x, z }) => x === at.x && z === at.z)
      }),
      events.on('columnRemove', at => {
        this.due.delete(columnKey(at.x, at.z))
        this.maps.delete(columnKey(at.x, at.z))
        tell('columnGone', at)
      }),
      events.on('particleSpawn', ({ entityId, ...particle }) => { if (this.particles.length < PARTICLES) this.particles.push({ ...particle, ...(entityId !== undefined && { entity: String(entityId) }) }) }),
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
    for (const { x, z } of world.columns.values()) this.renew({ x, z })
    this.entities.clear()
    this.surroundings.forget()
    this.aiming.forget()
    this.tell('turned', { ...this.look, turn: this.turn })
    this.health()
  }

  /** The page has turned the player, unless something else has done so since. */
  turned ({ yaw, pitch, turn }: { yaw: number, pitch: number, turn: number }): void {
    if (turn !== this.turn) return
    this.client.input.look(pitch, yaw)
    this.look = { ...this.client.state.player.rotation }
  }

  private renew (at: { x: number, z: number }): void {
    this.due.set(columnKey(at.x, at.z), at)
    this.maps.set(columnKey(at.x, at.z), at)
  }

  private health (): void {
    const problems = [...this.client.problems.map(({ message }) => message), ...this.others()]
    this.problems = problems.length
    this.tell('health', { corrections: this.corrections, problems })
  }

  private block (position: Vec3): void {
    this.surroundings.changed(({ x, y, z }) => x === position.x >> 4 && y === position.y >> 4 && z === position.z >> 4)
    const { world } = this.client.state, x = position.x >> 4, z = position.z >> 4
    this.maps.set(columnKey(x, z), { x, z })
    this.tell('block', { ...position }, [BlockLayer.Normal, BlockLayer.Liquid].map(layer => runtimeIdAt(world, position, layer)))
  }

  private tick (): void {
    const { state, problems } = this.client
    if (state.world.dimension !== this.dimension) {
      this.dimension = state.world.dimension
      this.due.clear()
      this.maps.clear()
      this.all()
    }
    const { yaw, pitch } = state.player.rotation
    if (yaw !== this.look.yaw || pitch !== this.look.pitch) {
      this.look = { yaw, pitch }
      this.tell('turned', { yaw, pitch, turn: ++this.turn })
    }
    this.tell('pose', this.pose())
    this.aiming.tick()
    this.columns()
    this.surroundings.tick()
    this.moveEntities()
    if (this.particles.length) this.tell('particles', this.particles.splice(0))
    if (problems.length + this.others().length !== this.problems) this.health()
  }

  private pose (): Pose {
    const { state, state: { player, entities }, player: { position: at } } = this.client, vehicle = player.riding && entities.get(player.riding.entityId)
    // the client tells the server where its boat is, and not who sits in it
    const eyes = eyesOf(state).y, position = player.steers ? { ...at, y: eyes - EYES } : at
    return {
      tick: Number(player.tick),
      position,
      eyes: eyes - position.y,
      yaw: player.rotation.yaw,
      pitch: player.rotation.pitch,
      onGround: player.onGround,
      inWater: player.inWater,
      ...ownBody(this.client),
      ...(vehicle && { vehicle: { type: vehicle.type, yaw: vehicle.rotation.yaw } })
    }
  }

  /** The nearest ones first. */
  private columns (): void {
    const { state: { world }, player: { position } } = this.client
    const far = ({ x, z }: { x: number, z: number }) => Math.hypot(x * 16 + 8 - position.x, z * 16 + 8 - position.z)
    const nearest = (due: Map<string, { x: number, z: number }>) => {
      const some = [...due.values()].sort((a, b) => far(a) - far(b)).slice(0, COLUMNS)
      for (const { x, z } of some) due.delete(columnKey(x, z))
      return some
    }
    for (const { x, z } of nearest(this.maps)) {
      const map = mapOf(world, x, z)
      if (map) this.tell('map', map)
    }
    for (const at of nearest(this.due)) {
      const column = world.columns.get(columnKey(at.x, at.z))
      if (column) this.tell('column', { ...at, blocks: (column as unknown as Column).toJson() })
    }
  }

  private moveEntities (): void {
    const changed: EntityView[] = [], gone = new Set(this.entities.keys()), hook = hookOf(this.client.state)?.[0]
    for (const [id, entity] of this.client.state.entities) {
      const view = { ...viewOf(id, entity), ...(id === hook && { hooked: true }) }, text = JSON.stringify(view)
      gone.delete(view.id)
      if (this.entities.get(view.id) === text) continue
      this.entities.set(view.id, text)
      changed.push(view)
    }
    for (const id of gone) this.entities.delete(id)
    if (changed.length || gone.size) this.tell('entities', changed, [...gone])
  }
}

function viewOf (id: bigint, entity: Entity): EntityView {
  const { type, metadata, item, position: { x, y, z }, rotation: { yaw, headYaw, pitch } } = entity, name = metadata.get('nametag')
  return { id: String(id), type, ...(typeof name === 'string' && name && { name }), ...(item && { item: item.name }), position: { x, y, z }, yaw, headYaw, pitch, ...bodyOf(entity), ...(type === 'area_effect_cloud' && { cloud: cloudOf(entity) }) }
}
