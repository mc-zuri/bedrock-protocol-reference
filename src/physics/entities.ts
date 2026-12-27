// Where the client shows the entities around the player: not where the last packet has them. It goes there in steps, and until 1.26.60 it
// plays what the server said a few ticks late.
import { Vec3 as Vector3 } from 'vec3'
import type { Box, EngineVehicle, Interpolator, PredictedMovement } from './prismarine-physics.d.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { PacketIn } from '../protocol/wire.ts'
import type { Riding } from '../state/player.ts'
import type { ClientState, Entity } from '../state/state.ts'

const f = Math.fround
const TICK_NS = 50_000_000

const HORSES: ReadonlySet<string> = new Set(['horse', 'donkey', 'mule', 'skeleton_horse', 'zombie_horse'])
const BOATS: ReadonlySet<string> = new Set(['boat', 'chest_boat'])
const MINECARTS: ReadonlySet<string> = new Set(['minecart', 'chest_minecart', 'hopper_minecart', 'tnt_minecart', 'command_block_minecart'])
/** The position of a boat is this much over its floor. */
const BOAT_FLOOR = 0.375
/** Of the one who steers a boat, when the server does not say it. */
const SEAT: Vec3 = { x: 0, y: 1.0200101, z: 0 }

interface Turn { x: number, y: number }

export interface View {
  position: Vec3
  /** Where it was before this tick. */
  before: Vec3
  turn: Turn
  turnBefore: Turn
  onGround: boolean
  follower: PredictedMovement
  /** How far a horse has reared, now and before this tick. */
  rearing: number
  rearedBefore: number
  /** The horse has reared by itself, as its rider let go the jump: until the server sends its flags again. */
  jumped?: unknown
}

export interface EntityRules {
  /** What the server says is played late, from a history: before 1.26.60. */
  history: boolean
  /** The client moves the boat, or the tame horse, that the player steers. The server moves all others, such as a minecart. */
  steers: boolean
  follow: (options: { time: number, sequence: { next: number }, interpolates: boolean }) => PredictedMovement
  /** An angle as the packets of moves have it: a byte. */
  quantise: (degrees: number) => number
}

export const kindOf = ({ type }: Entity): string => type.replace(/^minecraft:/, '')
const isSet = ({ metadata }: Entity, flag: string): boolean => (metadata.get('flags') as Record<string, unknown> | undefined)?.[flag] === true
const numberOf = ({ metadata }: Entity, key: string, other: number): number => { const value = metadata.get(key); return typeof value === 'number' ? value : other }
const touches = (a: Box, b: Box): boolean => a.maxX > b.minX && a.minX < b.maxX && a.maxY > b.minY && a.minY < b.maxY && a.maxZ > b.minZ && a.minZ < b.maxZ

export class Entities {
  readonly views = new Map<bigint, View>()
  private readonly state: ClientState
  private readonly rules: EntityRules
  private readonly sequence = { next: 0 }
  /** The boats as the tick found them: the player does not collide with where they go in it. */
  private solid: Box[] = []

  constructor (state: ClientState, rules: EntityRules) {
    this.state = state
    this.rules = rules
  }

  /** After the packet is in the state. */
  handlePacket ({ name, params }: PacketIn, vehicle: EngineVehicle | undefined): void {
    if (name === 'add_entity') this.add(BigInt(params.runtime_id ?? params.runtime_entity_id ?? 0))
    else if (name === 'remove_entity') for (const id of this.views.keys()) { if (!this.state.entities.has(id)) this.views.delete(id) }
    if (name === 'move_entity' || name === 'move_entity_delta') this.move(BigInt(params.runtime_entity_id), vehicle)
    else if (name === 'set_entity_motion') this.push(BigInt(params.runtime_entity_id), params.velocity, false, vehicle)
    else if (name === 'motion_prediction_hints') this.push(BigInt(params.entity_runtime_id), params.velocity, params.on_ground, vehicle)
  }

  /** The step of all entities, before the player's. `letGo`: the rider has just let go a jump. */
  step (vehicle: EngineVehicle | undefined, letGo: boolean): void {
    this.solid = [...this.views].flatMap(([id, view]) => BOATS.has(kindOf(this.entity(id))) ? [this.boatBox(id, view)] : [])
    for (const [id, view] of this.views) {
      view.before = view.position
      view.turnBefore = view.turn
      if (steers(vehicle, id)) continue
      const { pos, rot } = view.follower.step(view.position, view.turn), entity = this.entity(id), kind = kindOf(entity)
      view.position = pos
      view.turn = rot
      if (HORSES.has(kind)) {
        if (letGo && !this.rules.steers && vehicle?.entityId === id && vehicle.controlling && isSet(entity, 'can_power_jump')) view.jumped = entity.metadata.get('flags')
        rear(view, entity)
      }
      const { positionSteps, rotationSteps, headYawSteps } = view.follower.interpolator
      if (!view.onGround || MINECARTS.has(kind) || !(positionSteps || rotationSteps || headYawSteps)) continue
      // just under the top of a block: it stands on it
      const top = Math.floor(f(pos.y + f(0.0099999998)))
      if (top !== Math.floor(pos.y)) view.position = { ...pos, y: top }
    }
  }

  /** After the player's step: where each entity goes next. */
  predict (tick: bigint, vehicle: EngineVehicle | undefined): void {
    for (const [id, view] of this.views) {
      const ridden = vehicle?.entityId === id, steered = ridden && vehicle.predicted
      if (steered) view.position = plain(vehicle.pos)
      if (this.rules.history || steered) {
        const { setPos, setRot } = view.follower.tick(Number(tick) * TICK_NS, { pos: view.position, rot: view.turn, headYaw: this.entity(id).rotation.headYaw, onGround: view.onGround }, steered, ridden && !steered && vehicle.controlling)
        if (setPos) view.position = plain(setPos)
        if (setRot) view.turn = { ...setRot }
      }
      if (ridden && !steered) this.follow(vehicle, ridden && vehicle.controlling)
    }
  }

  /** The vehicle is where the entity is, or where it goes when its rider holds the reins. */
  follow (vehicle: EngineVehicle, controlling: boolean): void {
    const view = this.views.get(vehicle.entityId)
    if (!view) return
    const target: Interpolator = view.follower.interpolator, going = controlling && target.positionSteps > 0
    const at = going ? target.pos : view.position
    vehicle.pos.set(at.x, at.y, at.z)
    vehicle.yaw = going ? target.rot.y : view.turn.y
    vehicle.posPrev = { ...view.before }
  }

  /** The player has left a vehicle that it steered: the entity goes on from there. */
  release ({ entityId, pos, pitch, yaw, onGround = false }: EngineVehicle): void {
    const view = this.views.get(entityId)
    if (view) Object.assign(view, { position: plain(pos), turn: { x: pitch, y: yaw }, onGround })
  }

  vehicleOf ({ entityId, driver, angularVelocity }: Riding): EngineVehicle | undefined {
    const entity = this.state.entities.get(entityId), view = this.views.get(entityId)
    if (!entity || !view) return undefined
    const kind = kindOf(entity), horse = HORSES.has(kind), { position } = view, buoyancy = entity.metadata.get('buoyancy_data')
    return {
      id: entity.uniqueId,
      entityId,
      kind,
      pos: new Vector3(f(position.x), f(position.y), f(position.z)),
      vel: new Vector3(0, 0, 0),
      yaw: view.turn.y,
      pitch: 0,
      controlling: driver,
      seat: { ...this.state.player.seat ?? SEAT },
      angularVelocity: f(angularVelocity),
      buoyancyData: typeof buoyancy === 'string' ? buoyancy : undefined,
      onGround: entity.onGround,
      predicted: driver && this.rules.steers && (BOATS.has(kind) || (horse && isSet(entity, 'tamed') && isSet(entity, 'saddled'))),
      ...(entity.metadata.has('boundingbox_width') && { width: numberOf(entity, 'boundingbox_width', 0) }),
      ...(entity.metadata.has('boundingbox_height') && { height: numberOf(entity, 'boundingbox_height', 0) }),
      ...(horse && { movementSpeed: entity.attributes.get('minecraft:movement'), jumpStrength: entity.attributes.get('minecraft:horse.jump_strength'), canPowerJump: isSet(entity, 'can_power_jump') })
    }
  }

  /** The boats that a box touches: the engine does not ask while the player rides. */
  boatsIn (box: Box): Box[] {
    return this.solid.filter(boat => touches(boat, box))
  }

  dolphinIn (box: Box): boolean {
    return [...this.views].some(([id, { position }]) => {
      const entity = this.entity(id)
      return kindOf(entity) === 'dolphin' && touches(boxAt(position, numberOf(entity, 'boundingbox_width', 0.9), numberOf(entity, 'boundingbox_height', 0.6)), box)
    })
  }

  private entity (id: bigint): Entity { return this.state.entities.get(id)! }

  private boatBox (id: bigint, { position }: View): Box {
    const entity = this.entity(id)
    return boxAt({ ...position, y: f(position.y - f(BOAT_FLOOR)) }, numberOf(entity, 'boundingbox_width', 1.4), numberOf(entity, 'boundingbox_height', 0.455))
  }

  /** A packet is half a tick older than the tick that takes it. */
  private get now (): number { return Number(this.state.player.tick) * TICK_NS - TICK_NS / 2 }

  private add (id: bigint): void {
    const entity = this.state.entities.get(id)
    if (!entity) return
    const { position, rotation: { pitch, yaw, headYaw }, velocity } = entity, kind = kindOf(entity)
    const view: View = {
      position, before: position, turn: { x: pitch, y: yaw }, turnBefore: { x: pitch, y: yaw }, onGround: !MINECARTS.has(kind) && kind !== 'arrow', rearing: 0, rearedBefore: 0,
      follower: this.rules.follow({ time: this.now, sequence: this.sequence, interpolates: this.rules.steers || !BOATS.has(kind) })
    }
    if (this.rules.history) view.follower.addActor(position, view.turn, headYaw, velocity, this.now)
    this.views.set(id, view)
  }

  private move (id: bigint, vehicle: EngineVehicle | undefined): void {
    const entity = this.state.entities.get(id), view = this.views.get(id)
    if (!entity || !view || steers(vehicle, id)) return
    const { position, rotation: { pitch, yaw, headYaw }, onGround } = entity, { follower, follower: { interpolator } } = view
    const { quantise } = this.rules, rot = { x: quantise(pitch), y: quantise(yaw) }
    view.onGround = onGround
    if (this.rules.history && follower.accepting) follower.addMove(position, rot, quantise(headYaw), onGround, this.now)
    else Object.assign(interpolator, { pos: { ...position }, rot, headYaw: 0, headYawSteps: 0, positionSteps: 3, rotationSteps: 3 })
  }

  private push (id: bigint, velocity: Vec3, onGround: boolean, vehicle: EngineVehicle | undefined): void {
    const view = this.views.get(id)
    if (view && this.rules.history && !steers(vehicle, id) && view.follower.accepting) view.follower.addMotion({ ...velocity }, onGround, this.now)
  }
}

/** The client moves it itself, and does not listen to the server. */
const steers = (vehicle: EngineVehicle | undefined, id: bigint): boolean => vehicle?.entityId === id && vehicle.predicted
const plain = ({ x, y, z }: Vec3): Vec3 => ({ x, y, z })

/** A box that stands at a position. */
function boxAt ({ x, y, z }: Vec3, width: number, height: number): Box {
  const half = f(f(width) * f(0.5))
  return { minX: f(x - half), minY: y, minZ: f(z - half), maxX: f(x + half), maxY: f(y + f(height)), maxZ: f(z + half) }
}

function rear (view: View, entity: Entity): void {
  const now = view.rearing
  view.rearedBefore = now
  if (view.jumped !== entity.metadata.get('flags')) view.jumped = undefined
  if (view.jumped || isSet(entity, 'rearing')) view.rearing = Math.min(1, f(f(f(f(1 - now) * f(0.40000001)) + f(0.050000001)) + now))
  else view.rearing = Math.max(0, f(f(f(f(f(f(f(f(0.80000001) * now) * now) * now) - now) * f(0.60000002)) + f(-0.050000001)) + now))
}

/** Where the rider of a vehicle sits that the server moves: where the client shows it before the tick's step. `turned`: its frames are drawn. */
export function seatOf ({ seat }: EngineVehicle, { before, turnBefore, rearedBefore }: View, turned: boolean, eyeHeight: number): Vec3 {
  const radians = f((turned ? turnBefore.y : 0) * f(0.017453292)), sin = f(Math.sin(radians)), cos = f(Math.cos(radians))
  const at = { x: f(f(seat.x * cos) - f(seat.z * sin)), z: f(f(seat.x * sin) + f(seat.z * cos)) }
  const y = f(before.y + f(seat.y))
  const back = f(f(0.7) * rearedBefore)
  if (rearedBefore > 0) return { x: f(before.x + f(sin * back)), y: f(f(y + f(f(0.15) * rearedBefore)) - f(eyeHeight)), z: f(before.z - f(cos * back)) }
  return { x: f(before.x + f(at.x)), y: f(y - f(eyeHeight)), z: f(f(at.z) + before.z) }
}
