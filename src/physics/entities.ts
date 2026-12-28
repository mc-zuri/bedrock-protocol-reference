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
export const isBoat = (kind: string): boolean => BOATS.has(kind)
const MINECARTS: ReadonlySet<string> = new Set(['minecart', 'chest_minecart', 'hopper_minecart', 'tnt_minecart', 'command_block_minecart'])
/** The position of a boat is this much over its floor. */
export const BOAT_FLOOR = 0.375
/** Of the one who steers a boat, when the server does not say it. */
const SEAT: Vec3 = { x: 0, y: 1.0200101, z: 0 }

interface Turn { x: number, y: number }

export interface View {
  position: Vec3
  /** Where it was before this tick. */
  before: Vec3
  turn: Turn
  turnBefore: Turn
  /** The yaw that the last frame had it at. */
  drawnYaw: number
  onGround: boolean
  /** The ticks since it came: ten for each in which a boat had a big wave. */
  age: number
  follower: PredictedMovement
  /** Where the last input had it. */
  told: Vec3
  /** Where the server had it last, before a ride in which it was the client's own. */
  said: Vec3
  /** The ride is over, and the server has not moved it since. */
  left?: boolean
  /** The last tick has found where the server's moves have it. */
  goes?: boolean
  /** It has gone where the server's moves have it in this tick. */
  gone?: boolean
  /** What the server has last said that the horse does, while the player steers it. */
  flags?: unknown
  /** Where the server has moved it in this tick, on 1.16.201: it goes there from the next one. */
  next?: { pos: Vec3, rot: Turn } | undefined
  /** Where the server had a boat before the ride, when it moves it again: it is there in its next tick, and carries who stands on it until then. */
  returns?: Vec3 | undefined
  /** Where what the server has said of a boat has it after the tick, whatever it did itself, and where the last tick left it. */
  pulled?: Vec3 | undefined
  was?: Vec3
  /** Its yaw before the last tick. */
  turnedFrom: number
  /** How far a horse has reared, now and before this tick. */
  rearing: number
  rearedBefore: number
  /** The horse has reared by itself, as its rider let go the jump: until the server sends its flags again. */
  jumped?: unknown
}

export interface EntityRules {
  /** What the server says is played late, from a history: from 1.16.210 to before 1.26.60. */
  history: boolean
  /** The client moves the boat, or the tame horse, that the player steers. The server moves all others, such as a minecart. */
  steers: boolean
  /** Before 1.20.60: what the player steers is the client's own, and the server is only told where it is. */
  owns: boolean
  /** Before 1.18.0 (not on 1.16.201) and from 1.20.0 what the server has said of such a vehicle is not forgotten: it is pulled there until all of it is played, and a boat goes back there after the ride. */
  remembers: boolean
  /** The same of a boat: not from 1.17.30 to 1.19.80. */
  remembersBoats: boolean
  /** What the server has said before the ride still moves what the player steers: before 1.20.80. */
  pulls: boolean
  /** From 1.20.0 a horse is put there at once for as long as it is not all played. */
  landsHorses: boolean
  /** Before 1.21.130 (seen up to 1.21.124, not on 1.26.10) who takes the reins starts where the vehicle was going, and not where it is shown. */
  startsAhead: boolean
  /** The client moves its vehicle before it reads the keys and the packets of the tick, and is moved to the last of what the server has said too. */
  vehiclesFirst: boolean
  /** What the player steers where vehicles go first, and before 1.19.70 what the server moves: the input has the rider where the last frame drew it. */
  showsFrames: (steered: boolean) => boolean
  /** How far into the tick that frame was, by where the rider would sit at each time: when no one else says it. */
  drawnAt: (seat: (at: number) => Vec3) => number | undefined
  eyeHeight: number
  /** Before 1.21.0 a boat stays where it is while there is nothing new to go to, and starts a ride from there. */
  jumpsBoats: boolean
  /** On 1.17.40, 1.18.0 and from 1.21.0 a boat goes in steps to where the server's moves have it; on the others it is there at once. */
  glidesBoats: boolean
  /** On 1.17.40, 1.18.0 and from 1.20.0 until then such a boat goes there before the player moves. */
  boatsFirst: boolean
  /** A boat that goes back after its ride does so only after the player's step, also where the boats go first: before 1.20.30. */
  boatsLinger: boolean
  /** What is drawn for a big wave under a boat that no one steers, 0 to 1. */
  wave: () => number
  /** When a packet has come, or else the tick, in nanoseconds: when something else than the ticks tells the time. */
  time: (packet?: unknown) => number | undefined
  follow: (options: { time: number, sequence: { next: number }, interpolates: boolean, waits: boolean }) => PredictedMovement
  /** An angle as the packets of moves have it: a byte. */
  quantise: (degrees: number) => number
  /** Of an angle in degrees, as the build computes them. */
  sinCosDeg: (degrees: number) => { sin: number, cos: number }
}

/** How often a boat has a big wave. */
const BIG_WAVE = 0.03

export const kindOf = ({ type }: Entity): string => type.replace(/^minecraft:/, '')
const isSet = ({ metadata }: Entity, flag: string, among = 'flags'): boolean => (metadata.get(among) as Record<string, unknown> | undefined)?.[flag] === true
const numberOf = ({ metadata }: Entity, key: string, other: number): number => { const value = metadata.get(key); return typeof value === 'number' ? value : other }
const touches = (a: Box, b: Box): boolean => a.maxX > b.minX && a.minX < b.maxX && a.maxY > b.minY && a.minY < b.maxY && a.maxZ > b.minZ && a.minZ < b.maxZ

export class Entities {
  readonly views = new Map<bigint, View>()
  private readonly state: ClientState
  readonly rules: EntityRules
  private readonly sequence = { next: 0 }
  /** What is solid, the boats and what the server says is, as the tick found it: the player does not collide with where it goes in the tick. */
  private solid: Box[] = []

  /** The content of the packet that is handled. */
  private packet: unknown

  constructor (state: ClientState, rules: EntityRules) {
    this.state = state
    this.rules = rules
  }

  /** After the packet is in the state. */
  handlePacket ({ name, params }: PacketIn, vehicle: EngineVehicle | undefined): void {
    this.packet = params
    if (name === 'add_entity') this.add(BigInt(params.runtime_id ?? params.runtime_entity_id ?? 0))
    else if (name === 'remove_entity') for (const id of this.views.keys()) { if (!this.state.entities.has(id)) this.views.delete(id) }
    if (name === 'move_entity' || name === 'move_entity_delta') this.move(BigInt(params.runtime_entity_id), vehicle)
    else if (name === 'set_entity_motion') this.push(BigInt(params.runtime_entity_id), params.velocity, false, vehicle)
    else if (name === 'motion_prediction_hints') this.push(BigInt(params.entity_runtime_id), params.velocity, params.on_ground, vehicle)
  }

  /** The step of all entities, before the player's. `letGo`: the rider has just let go a jump. `drawnAt`: how far into the tick before the last frame was drawn, which is known when `framed`. */
  step (vehicle: EngineVehicle | undefined, letGo: boolean, drawnAt: number | undefined, framed: boolean): void {
    if (this.rules.boatsFirst) {
      for (const [id, view] of this.views) {
        if ((view.returns && this.rules.boatsLinger) || this.state.player.riding?.entityId === id || !BOATS.has(kindOf(this.entity(id)))) continue
        this.play(id, view, this.state.player.tick, false, false)
        const { pos, rot } = view.follower.step(view.position, view.turn)
        Object.assign(view, { position: pos, turn: rot })
        view.gone = true
      }
    }
    this.solid = [...this.views].flatMap(([id, view]) => {
      const entity = this.entity(id)
      if (BOATS.has(kindOf(entity))) return [this.boatBox(id, view)]
      return isSet(entity, 'collidable', 'flags_extended') ? [boxAt(view.position, numberOf(entity, 'boundingbox_width', 1), numberOf(entity, 'boundingbox_height', 1))] : []
    })
    for (const [id, view] of this.views) {
      if (view.returns) view.position = view.returns
      view.returns = undefined
      view.before = view.position
      if (drawnAt !== undefined) view.drawnYaw = between(view.turnBefore.y, view.turn.y, drawnAt)
      view.turnedFrom = view.turnBefore.y
      view.turnBefore = view.turn
      if (steers(vehicle, id)) {
        if (framed) vehicle!.renderYaw = view.drawnYaw
        const { horse } = vehicle!, flags = this.entity(id).metadata.get('flags')
        view.rearedBefore = horse?.standAnimO ?? 0
        // what is the client's own rears until the server says that it does not
        if (horse && this.rules.owns && flags !== view.flags) horse.standing = isSet(this.entity(id), 'rearing')
        view.flags = flags
        continue
      }
      if (view.gone) continue
      const { pos, rot, rotPrev } = view.follower.step(view.position, view.turn), entity = this.entity(id), kind = kindOf(entity)
      view.position = pos
      view.turn = rot
      view.turnBefore = rotPrev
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
      view.age += BOATS.has(kindOf(this.entity(id))) && this.rules.wave() <= BIG_WAVE ? 10 : 1
      const ridden = vehicle?.entityId === id, steered = ridden && vehicle.predicted
      if (steered) {
        view.position = plain(vehicle.pos)
        view.turn = { x: vehicle.pitch, y: vehicle.yaw }
      }
      if (view.next) goTo(view, view.next)
      view.next = undefined
      if (steered && this.rules.pulls) continue
      if ((this.rules.history || steered) && !view.gone) this.play(id, view, tick, steered, ridden && !steered && vehicle.controlling)
      view.gone = false
      if (ridden && !steered) this.follow(vehicle, ridden && vehicle.controlling)
    }
  }

  /** A tick of what the server has said of an entity. */
  private play (id: bigint, view: View, tick: bigint, steered: boolean, controlled: boolean): void {
    const { outcome, setPos, setRot } = view.follower.tick(this.rules.time() ?? Number(tick) * TICK_NS, { pos: view.position, rot: view.turn, headYaw: this.entity(id).rotation.headYaw, onGround: view.onGround }, steered, controlled)
    view.goes = outcome === 'interpolated'
    if (setPos) view.position = plain(setPos)
    if (setRot) view.turn = { ...setRot }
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

  /** Where the input of the tick has the rider. */
  seat (vehicle: EngineVehicle, turned: boolean): Vec3 {
    const view = this.views.get(vehicle.entityId)!, { showsFrames, drawnAt } = this.rules, { before, turnBefore } = view
    view.told = before
    if (!showsFrames(vehicle.predicted)) {
      if (!vehicle.predicted || !this.rules.owns) return seatOf(vehicle, view, turned, this.rules)
      const turning = (at: number) => seatOf(vehicle, { ...view, drawnYaw: between(view.turnedFrom, turnBefore.y, at) }, turned, this.rules)
      return turning(drawnAt(turning) ?? 1)
    }
    const [to, yaw, reared = view.rearedBefore] = vehicle.predicted ? [vehicle.pos, vehicle.yaw, vehicle.horse?.standAnimO] : [view.position, view.turn.y]
    const seat = (at: number) => seatOf(vehicle, { ...view, before: along(before, to, at), drawnYaw: between(turnBefore.y, yaw, at), rearedBefore: f(view.rearedBefore + f(f(reared - view.rearedBefore) * f(at))) }, turned, this.rules)
    const at = drawnAt(seat) ?? 1
    view.told = along(before, to, at)
    return seat(at)
  }

  /** Where the vehicles have their tick first a horse has had this one before the player got on. */
  stays (vehicle: EngineVehicle): void {
    const { position: { x, y, z }, turn } = this.views.get(vehicle.entityId)!
    if (!this.rules.vehiclesFirst || !HORSES.has(vehicle.kind)) return
    vehicle.pos.set(x, y, z)
    vehicle.box = undefined
    vehicle.yaw = turn.y
  }

  /** What the server has said of a vehicle until the player steers it is played to its end: the client moves it on from there. */
  pull (vehicle: EngineVehicle, tick: bigint, mounts: boolean): void {
    const view = this.views.get(vehicle.entityId)!, { items, interpolator } = view.follower, { landsHorses, vehiclesFirst } = this.rules, remembers = this.remembers(vehicle.entityId)
    const place = ({ x, y, z }: Vec3) => {
      vehicle.pos.set(x, y, z)
      vehicle.box = undefined
    }
    const decide = () => view.follower.tick(this.rules.time() ?? Number(tick) * TICK_NS, { pos: view.position, rot: view.turn, headYaw: 0, onGround: view.onGround }, false, false).outcome === 'interpolated'
    if (HORSES.has(vehicle.kind)) {
      // a horse goes there in steps, and has no speed of its own until it is there; the step of the tick in which the player gets on is done
      if (!mounts) {
        if (interpolator.positionSteps > 0) vehicle.vel.set(0, 0, 0)
        const { pos, rot } = view.follower.step(view.position, view.turn)
        place(pos)
        vehicle.yaw = rot.y
      }
      if (remembers && decide() && landsHorses) {
        place(interpolator.pos)
        vehicle.vel.set(0, 0, 0)
      }
      return
    }
    // a boat starts from where it was, and only then goes on to what was said
    if (!remembers) return
    if (vehiclesFirst) view.was = view.pulled ?? plain(vehicle.pos)
    view.follower.finishes = true
    const goes = view.goes, interpolated = view.goes = decide(), { pos } = interpolator
    interpolator.positionSteps = interpolator.rotationSteps = 0
    view.pulled = interpolated && items.length > 1 ? plain(pos) : undefined
    if (mounts || !interpolated || (vehiclesFirst ? !goes : items.length < 2)) return
    place(pos)
    if (vehiclesFirst) view.before = plain(pos)
  }

  /** Where it goes in this tick. The water slows a boat twice. */
  goes ({ entityId, predicted, pos, vel, kind, onGround }: EngineVehicle): Vec3 {
    const slowed = isBoat(kind) ? f(0.9) * f(0.9) : 1
    return predicted ? { x: f(pos.x + f(vel.x * slowed)), y: onGround ? pos.y : f(pos.y + vel.y), z: f(pos.z + f(vel.z * slowed)) } : this.views.get(entityId)!.position
  }

  /** Before 1.21.30 who gets off does so from where the last input had it. */
  followBack (vehicle: EngineVehicle): void {
    const view = this.views.get(vehicle.entityId)
    if (!view) return
    const { told, before, position, turnBefore } = view
    vehicle.pos.set(told.x, told.y, told.z)
    vehicle.posPrev = { x: told.x + before.x - position.x, y: told.y, z: told.z + before.z - position.z }
    vehicle.yaw = turnBefore.y
  }

  private remembers (id: bigint): boolean { return BOATS.has(kindOf(this.entity(id))) ? this.rules.remembersBoats : this.rules.remembers }

  /** The player has left a vehicle that it steered: the entity goes on from there. */
  release (vehicle: EngineVehicle): void {
    const { entityId, pitch, yaw, onGround = false } = vehicle, still = this.rules.vehiclesFirst && this.rules.owns && isBoat(vehicle.kind)
    const pos = still ? this.goes(vehicle) : vehicle.pos
    const view = this.views.get(entityId)
    if (!view) return
    Object.assign(view, { position: plain(pos), turn: { x: pitch, y: yaw }, onGround, left: true })
    view.gone = still
    view.follower.finishes = false
    // what the server has said of it is of before the ride
    if (!this.rules.owns || this.remembers(entityId)) return
    if (this.rules.jumpsBoats && BOATS.has(kindOf(this.entity(entityId)))) view.follower.forget()
    else view.follower.tick(this.now, { pos: view.position, rot: view.turn, headYaw: 0, onGround }, true, false)
  }

  vehicleOf ({ entityId, driver, angularVelocity }: Riding): EngineVehicle | undefined {
    const entity = this.state.entities.get(entityId), view = this.views.get(entityId)
    if (!entity || !view) return undefined
    const kind = kindOf(entity), horse = HORSES.has(kind), { interpolator } = view.follower, buoyancy = entity.metadata.get('buoyancy_data')
    const predicted = driver && this.rules.steers && (BOATS.has(kind) || (horse && isSet(entity, 'tamed') && isSet(entity, 'saddled')))
    const position = predicted && this.rules.startsAhead && !(horse && this.rules.vehiclesFirst) && interpolator.positionSteps > 0 ? interpolator.pos : view.position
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
      onGround: view.onGround,
      // where the vehicles have their tick first it has not had this one
      age: this.rules.owns ? view.age - Number(this.rules.vehiclesFirst) : undefined,
      serverAuthOnlyDismount: isSet(entity, 'does_server_auth_only_dismount', 'flags_extended'),
      predicted,
      ...(entity.metadata.has('boundingbox_width') && { width: numberOf(entity, 'boundingbox_width', 0) }),
      ...(entity.metadata.has('boundingbox_height') && { height: numberOf(entity, 'boundingbox_height', 0) }),
      ...(horse && strengthOf(entity))
    }
  }

  /** An effect that begins or ends in the ride makes the horse faster or slower. */
  strengthen (vehicle: EngineVehicle): void {
    const entity = this.state.entities.get(vehicle.entityId)
    if (entity && HORSES.has(vehicle.kind)) Object.assign(vehicle, strengthOf(entity))
  }

  /** The solid entities that a box touches: the engine does not ask while the player rides. */
  solidIn (box: Box): Box[] {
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
  private get now (): number { return this.rules.time(this.packet) ?? Number(this.state.player.tick) * TICK_NS - TICK_NS / 2 }

  private add (id: bigint): void {
    const entity = this.state.entities.get(id)
    if (!entity) return
    const { position, rotation: { pitch, yaw, headYaw }, velocity } = entity, kind = kindOf(entity)
    const view: View = {
      position, before: position, told: position, said: position, turn: { x: pitch, y: yaw }, turnBefore: { x: pitch, y: yaw }, turnedFrom: yaw, drawnYaw: yaw, onGround: !MINECARTS.has(kind) && kind !== 'arrow', age: 0, rearing: 0, rearedBefore: 0,
      follower: this.rules.follow({ time: this.now, sequence: this.sequence, interpolates: !BOATS.has(kind) || (this.rules.steers && this.rules.glidesBoats), waits: BOATS.has(kind) && this.rules.jumpsBoats })
    }
    if (this.rules.history) view.follower.addActor(position, view.turn, headYaw, velocity, this.now)
    this.views.set(id, view)
  }

  private move (id: bigint, vehicle: EngineVehicle | undefined): void {
    const entity = this.state.entities.get(id), view = this.views.get(id)
    if (!entity || !view || steers(vehicle, id)) return
    const { position, rotation: { pitch, yaw, headYaw }, onGround } = entity, { follower } = view
    const { quantise } = this.rules, rot = { x: quantise(pitch), y: quantise(yaw) }
    view.onGround = onGround
    if (view.left && this.rules.remembersBoats && BOATS.has(kindOf(entity))) view.returns = view.said
    view.left = false
    view.said = position
    if (this.rules.history && follower.accepting) follower.addMove(position, rot, quantise(headYaw), onGround, this.now)
    else if (this.rules.vehiclesFirst && BOATS.has(kindOf(entity))) Object.assign(view, { position, turn: rot })
    else if (this.rules.vehiclesFirst) view.next = { pos: position, rot }
    else goTo(view, { pos: position, rot })
  }

  private push (id: bigint, velocity: Vec3, onGround: boolean, vehicle: EngineVehicle | undefined): void {
    const view = this.views.get(id)
    if (view && this.rules.history && !steers(vehicle, id) && view.follower.accepting) view.follower.addMotion({ ...velocity }, onGround, this.now)
  }
}

const strengthOf = (entity: Entity) => ({ movementSpeed: entity.attributes.get('minecraft:movement'), jumpStrength: entity.attributes.get('minecraft:horse.jump_strength'), canPowerJump: isSet(entity, 'can_power_jump') })

/** It goes there in three steps. */
function goTo ({ follower }: View, { pos, rot }: { readonly pos: Vec3, readonly rot: Turn }): void {
  Object.assign(follower.interpolator, { pos: { ...pos }, rot, headYaw: 0, headYawSteps: 0, positionSteps: 3, rotationSteps: 3 })
}

/** The client moves it itself, and does not listen to the server. */
const steers = (vehicle: EngineVehicle | undefined, id: bigint): boolean => vehicle?.entityId === id && vehicle.predicted
/** An angle on the short way from one to another. */
const between = (from: number, to: number, part: number): number => {
  const turn = f(f(f(to - from) + 180) % 360)
  return f(f(f((turn < 0 ? f(turn + 360) : turn) - 180) * f(part)) + from)
}
export const plain = ({ x, y, z }: Vec3): Vec3 => ({ x, y, z })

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

/** A part of the way from one place to another. */
const along = (from: Vec3, to: Vec3, at: number): Vec3 => ({ x: f(from.x + f(f(to.x - from.x) * f(at))), y: f(from.y + f(f(to.y - from.y) * f(at))), z: f(from.z + f(f(to.z - from.z) * f(at))) })

/** Where the rider of a vehicle sits that the server moves: where the client shows it before the tick's step. `turned`: its frames are drawn. */
function seatOf ({ seat }: EngineVehicle, { before, drawnYaw, rearedBefore }: View, turned: boolean, { eyeHeight, sinCosDeg }: EntityRules): Vec3 {
  const heading = turned ? drawnYaw : 0, { sin, cos } = sinCosDeg(heading)
  const at = { x: f(f(seat.x * cos) - f(seat.z * sin)), z: f(f(seat.x * sin) + f(seat.z * cos)) }
  const y = f(before.y + f(seat.y))
  if (rearedBefore > 0) {
    // the client takes these from a table of a turn in 65,536 parts
    const back = f(f(0.7) * rearedBefore), part = f(f(heading * f(0.017453292)) * f(10430.378)), sine = (index: number) => f(Math.sin((index & 65535) * Math.PI / 32768))
    return { x: f(before.x + f(sine(Math.trunc(part)) * back)), y: f(f(y + f(f(0.15) * rearedBefore)) - f(eyeHeight)), z: f(before.z - f(sine(Math.trunc(f(part + 16384))) * back)) }
  }
  return { x: f(before.x + f(at.x)), y: f(y - f(eyeHeight)), z: f(f(at.z) + before.z) }
}
