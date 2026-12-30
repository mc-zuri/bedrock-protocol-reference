// BedrockPhysicsEngine: wraps prismarine-physics' Bedrock engine and BedrockSession behind PhysicsEngine.
import prismarinePhysics, { type Box, type BedrockPhysics, type BedrockSession, type EngineBody, type EngineControl, type EngineVehicle, type EngineWorld } from 'prismarine-physics'
import { createRequire } from 'node:module'
import { Vec3 as Vector3 } from 'vec3'
import type { OwnMovement } from '../protocol/codecs/client_movement_prediction_sync.ts'
import type { AuthInputPhysics } from '../protocol/codecs/player_auth_input.ts'
import { Enchantment } from '../protocol/enums.ts'
import { enchantmentIn } from '../protocol/nbt.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { PacketIn } from '../protocol/wire.ts'
import type { LatchedInput } from '../state/input.ts'
import type { PlayerState, Riding, Steered } from '../state/player.ts'
import type { ClientState, Globals } from '../state/state.ts'
import type { Foresight, PhysicsEngine } from './types.ts'
import { startsDry } from '../state/using.ts'
import { BOAT_FLOOR, Entities, isBoat, plain } from './entities.ts'
import { createWorldAdapter } from './world-adapter.ts'

const require = createRequire(import.meta.url)
const f = Math.fround
const between = (min: number, max: number): number => f(f(f(max - min) * 0.5) + min)
const middleOf = ({ minX, minY, minZ, maxX, maxY, maxZ }: Box): Vec3 => ({ x: between(minX, maxX), y: between(minY, maxY), z: between(minZ, maxZ) })

/** An angle as the packets of moves have it: a byte, toward zero. */
function quantiseAngle (degrees: number): number {
  const rest = f(degrees % 360), turn = rest >= 180 ? f(rest - 360) : rest < -180 ? f(rest + 360) : rest
  return f(Math.trunc(f(turn * f(256 / 360))) * f(360 / 256))
}

/** From 1.20.60, but not from 1.21.130 to 1.26.3, whose input could say it: no packet of the server tells which. */
const steersVehicles = ({ version: { inputFlags }, registry: { version } }: Globals): boolean =>
  inputFlags.has('client_predicted_vehicle') && (version['<']('1.21.130') || version['>=']('1.26.10'))

/** How far the eyes that see are lower for who swims, before 1.20.0. */
const SWIMS_LOWER = 1.2

/** Before that the vehicle is the client's own: it tells the server where it goes, and the input only where the rider is seen. */
const ownsVehicles = ({ registry: { version } }: Globals): boolean => version['<']('1.20.61')

/** What a horse would leap, in percent, when its rider lets go the jump. `lags`: the engine has not counted the last tick yet. */
function leapOf ({ jumpRidingTicks: ticks = 0, jumpRidingScale: scale = 0, wasJumpingBefore }: NonNullable<EngineBody['bedrock']>, lags: boolean): number {
  const last = lags && wasJumpingBefore ? ticks > 8 ? f(f(f(2 / (ticks - 8)) * f(0.1)) + f(0.8)) : f((ticks + 1) * f(0.1)) : scale
  return Math.floor(f(last * 100))
}

const paddlesOf = (boat: EngineVehicle['boat']): Steered['paddles'] => boat && { left: boat.paddles[0].rowTime, right: boat.paddles[1].rowTime }

/** What the server is told of a vehicle that is the client's own. */
const steeredBy = ({ entityId, pos, posPrev, vel, pitch, yaw, onGround = false, stood, boat }: EngineVehicle, flew: boolean, leap: number | undefined): Steered => ({
  entityId,
  position: plain(pos),
  velocity: plain(vel),
  pitch,
  yaw,
  before: plain(posPrev!),
  onGround,
  stood,
  paddles: paddlesOf(boat),
  lands: flew && onGround && !boat,
  leap
})

/** The packets that put the player somewhere. */
const PLACES: ReadonlySet<string> = new Set(['move_player', 'correct_player_move_prediction'])
/** The flags that are not of what the player does. */
const TOUCHES: ReadonlySet<string> = new Set(['vertical_collision', 'horizontal_collision', 'block_breaking_delay_enabled'])
/** Who a firework rocket is on: the key that a minecart says with that it shows a block. */
const ROCKET_OWNER = 'minecart_has_display'

export interface BedrockPhysicsOptions {
  /** Whether Bedrock auto-jump is enabled (vanilla default: true). */
  autoJump?: boolean
  /** Whether frames are drawn: the seat turns with the vehicle only then. */
  drawsFrames?: boolean
}

export interface BodyStart {
  /** Player feet position (not eyes). */
  readonly position: Vec3
  readonly velocity: Vec3
  readonly onGround: boolean
  readonly collidedVertically: boolean
  readonly collidedHorizontally: boolean
}

function makeBody (start: BodyStart, autoJump: boolean): EngineBody {
  return {
    pos: new Vector3(start.position.x, start.position.y, start.position.z),
    vel: new Vector3(start.velocity.x, start.velocity.y, start.velocity.z),
    onGround: start.onGround,
    isCollidedVertically: start.collidedVertically,
    isCollidedHorizontally: start.collidedHorizontally,
    jumpTicks: 0,
    autoJump,
    attributes: {}
  }
}

/** The jump key gets the player off a mount that does nothing else with it. */
function leavesByJump ({ player: { riding }, entities }: ClientState): boolean {
  const flags = riding && entities.get(riding.entityId)?.metadata.get('flags') as Readonly<Record<string, unknown>> | undefined
  return flags !== undefined && flags['tamed'] === true && !['can_power_jump', 'can_dash', 'can_fly'].some(flag => flags[flag] === true)
}

const RADIANS = Math.PI / 180
/** The sine as the game has it, from a table of a whole turn. A quarter turn on, 16384, it is the cosine. */
const sine = (angle: number, on = 0): number => f(Math.sin((Math.trunc(angle * 10430.378 + on) & 65535) * Math.PI / 32768))

export class BedrockPhysicsEngine implements PhysicsEngine {
  autoJump: boolean
  drawsFrames: boolean
  /** What to draw for the big waves under a boat in the next tick, 0 to 1: chance when it is empty. */
  waves: number[] = []
  /** How far into the tick before the last frame was drawn, 0 to 1, for each of the next ticks, or that none was: at its end when it is empty. */
  frames: Array<number | undefined> = []

  /** When a packet has come (by its content), or else this tick, in nanoseconds. Where it says nothing the ticks are 50 ms apart. */
  time: (packet?: unknown) => number | undefined = () => undefined
  /** Where a vehicle really is that the player begins to steer, for who knows it better than the packets and their times say. */
  startsAt: (shown: Vec3) => Vec3 | undefined = () => undefined

  /** How far into the tick before the last frame was, by where the rider would sit at each time, for who knows where that was. */
  drawnAt: (seat: (at: number) => Vec3) => number | undefined = () => undefined

  private entities: Entities | undefined
  /** What the body rides, as the state had it. */
  private riding: Riding | undefined
  private state: ClientState | undefined
  private world: EngineWorld | undefined
  private physics: BedrockPhysics | undefined
  private session: BedrockSession | undefined
  private body: EngineBody
  private startGame: unknown
  /** Before 1.21.30 who gets off is not told to be a thousandth above the floor. */
  private low = false
  private owns = false
  /** Before 1.21.120 who gets on something stops in that tick, and not in the next. */
  private sitsStill = false
  private hopsOff = false
  /** The jump key has gone down, and gets the player off in the next tick. */
  private leaves = false
  /** The player has jumped off in the last tick, and whether the server has said so since. */
  private jumped?: 'off' | 'told' | undefined
  /** The player has been sent to another dimension, and the body is not there yet. */
  private sent = false
  /** Where the feet are when the tick begins. */
  private feet = 0
  private hasRocket = false
  private hadRocket = false
  private waiting = Math.random
  /** Corrections that came too soon: an input tells of one two ticks after the tick that it corrects. */
  private readonly early: PacketIn[] = []

  constructor ({ autoJump = true, drawsFrames = true }: BedrockPhysicsOptions = {}) {
    this.autoJump = autoJump
    this.drawsFrames = drawsFrames
    this.body = makeBody({ position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, onGround: true, collidedVertically: true, collidedHorizontally: false }, autoJump)
  }

  /** Standing eye height above feet from the attached physics engine (or vanilla default before attach). */
  get eyeHeight (): number { return this.physics?.eyeHeight ?? 1.6200100183486938 }

  attach (state: ClientState): void {
    this.state = state
    const { version } = state.globals.registry
    this.low = version['<']('1.21.30')
    this.owns = ownsVehicles(state.globals)
    this.sitsStill = version['<']('1.21.120')
    this.hopsOff = version['<']('1.16.210')
    const entities = this.entities = new Entities(state, {
      history: version['>=']('1.16.210') && version['<']('1.26.60'),
      steers: this.owns || steersVehicles(state.globals),
      owns: this.owns,
      landsHorses: this.owns && version['>=']('1.20.0'),
      pulls: version['<']('1.20.80'),
      remembers: version['<']('1.20.80') && (version['>=']('1.20.0') || (version['>=']('1.16.210') && version['<']('1.18.0'))),
      vehiclesFirst: state.globals.version.vehiclesFirst,
      startsAhead: version['<']('1.21.130'),
      remembersBoats: version['<']('1.20.80') && (version['>=']('1.20.0') || (version['>=']('1.16.210') && version['<']('1.17.30'))),
      jumpsBoats: version['<']('1.21.0'),
      glidesBoats: version['>=']('1.21.0') || (version['>=']('1.17.40') && version['<']('1.18.11')),
      boatsFirst: (version['>=']('1.17.30') && version['<']('1.18.11')) || (version['>=']('1.20.0') && version['<']('1.21.0')),
      boatsLinger: version['<']('1.20.30'),
      showsFrames: steered => steered ? state.globals.version.vehiclesFirst : version['<']('1.19.70'),
      drawnAt: seat => this.drawnAt(seat),
      eyeHeight: this.eyeHeight,
      wave: () => this.waiting(),
      time: packet => this.time(packet),
      follow: options => new prismarinePhysics.PredictedMovement({ ...options, fastMath: version['<']('1.26.20') }),
      quantise: quantiseAngle,
      sinCosDeg: degrees => this.physics!.sinCosDeg(degrees)
    })
    this.world = {
      ...createWorldAdapter(state.world, () => this.feet),
      solidEntityBoxes: box => entities.solidIn(box),
      dolphinsNear: box => entities.dolphinIn(box)
    }
    this.physics = prismarinePhysics.Physics(state.globals.registry, this.world)
    this.session = new prismarinePhysics.BedrockSession({ physics: this.physics, world: this.world })
  }

  beforePacket ({ name, params }: PacketIn): void {
    if (name !== 'update_block' || params.layer || !this.physics || !this.world) return
    const at = params.position ?? params.coordinates, before = at && this.world.getBlock(at)
    if (before) this.physics.blockReplaced(this.body, at, before.name)
  }

  foresee (): Foresight {
    const { body } = this
    // node reads the TypeScript of prismarine-physics only when its engine has begun
    const { cloneValue } = require('prismarine-physics/lib/bedrock/network/rewind.ts') as { cloneValue: <T>(value: T) => T }
    return { body, copyOfState: () => cloneValue(body.bedrock), copyOfVehicle: () => cloneValue(body.vehicle), simulate: copy => this.physics!.simulatePlayer(copy, this.world!) }
  }

  shownAt (entityId: bigint): Vec3 | undefined { return this.entities?.views.get(entityId)?.position }

  handlePacket (packet: PacketIn): void {
    if (!this.session || !this.physics) return
    this.entities!.handlePacket(packet, this.body.vehicle)
    if (packet.name === 'set_entity_link' && packet.params.link.rider_entity_id === this.state!.player.uniqueId) this.jumped &&= 'told'
    if (packet.name === 'change_dimension') this.sent = true
    // the player stands where it is put until it is there
    const { travel } = this.state!.player
    if (travel && PLACES.has(packet.name)) {
      // one that comes with the way there, and has the player do a tick again
      if (packet.name === 'correct_player_move_prediction' && travel.stage === 'new' && !this.isNewest(packet)) this.body.isCollidedVertically = false
      return
    }
    if (packet.name === 'start_game') {
      this.startGame = packet.params
      const raw = packet.params as Record<string, unknown>
      const at = (packet.params.player_position ?? raw['spawn']) as Vec3 | undefined
      if (at) this.placeEyes(at)
    } else if (packet.name === 'respawn' && (packet.params.state === 1 || String(packet.params.state) === 'ready_to_spawn')) {
      const p = packet.params
      const at = p.position ?? (p.x !== undefined && p.y !== undefined && p.z !== undefined ? { x: p.x, y: p.y, z: p.z } : undefined)
      if (at) this.placeEyes(at)
    } else if (packet.name === 'movement_effect' && packet.params.effect_duration > 0) {
      // prismarine-physics halves positive movement_effect durations (GLIDE_BOOST_RATE = 2) because older minecraft-data decoded zigzag32 as varint.
      this.session.handlePacket(packet.name, { ...packet.params, effect_duration: packet.params.effect_duration * 2 })
      return
    }
    if (packet.name === 'correct_player_move_prediction' && this.isNewest(packet)) {
      this.early.push(packet)
      return
    }
    this.session.handlePacket(packet.name, packet.params)
  }

  /** Resets the simulation session and body to a known feet position/velocity (useful for recording replay and test isolation). */
  reset (start: BodyStart): void {
    if (!this.physics || !this.world || !this.state) throw new Error('BedrockPhysicsEngine must be attached to a Client before reset()')
    this.session = new prismarinePhysics.BedrockSession({ physics: this.physics, world: this.world })
    if (this.startGame !== undefined) this.session.handlePacket('start_game', this.startGame)
    this.body = makeBody(start, this.autoJump)
    this.state.player.position = { x: start.position.x, y: f(f(start.position.y) + f(this.physics.eyeHeight)), z: start.position.z }
    this.state.player.velocity = { ...start.velocity }
    this.state.player.onGround = start.onGround
    this.state.player.wasOnGround = start.onGround
    this.state.player.lastReported = undefined
  }

  step (state: ClientState, input: LatchedInput): AuthInputPhysics {
    if (!this.physics || !this.session) this.attach(state)
    const physics = this.physics!, session = this.session!
    if (state.player.travel || state.player.bed) return this.stand(state, input)
    if (this.sent || state.player.gotUp) this.arrive(state.player)
    this.take(state)
    const { usingItem, itemUseStarted, fireworkUsed, riptideLaunch } = this.body
    // a jump that is let go before the input has not begun, but its key was hit
    const hit = input.pressedEdges.jump && !input.held.jump, raw = hit ? { ...input.raw, jumpPressed: true, jumpReleased: true } : input.raw
    const control: EngineControl = { ...input.held, ...(raw && { raw }), ...(input.screen && { screen: true }) }
    this.feet = this.body.vehicle?.pos.y ?? this.body.pos.y
    const { player } = state, entities = this.entities!, { bedrock } = this.body
    const ridden = this.body.vehicle, presses = ridden !== undefined && (input.pressedEdges.sneak === true || input.dismount === true)
    const asks = presses && ridden.serverAuthOnlyDismount === true, jumpsOff = ridden !== undefined && !asks && this.leaves, getsOff = jumpsOff || (presses && !asks)
    this.leaves = input.pressedEdges.jump === true && leavesByJump(state)
    const letGo = !input.held.jump && bedrock?.wasJumping === true && (bedrock.jumpRidingTicks ?? 0) >= 0
    const leap = this.owns && letGo && ridden?.horse && ridden.predicted ? leapOf(bedrock!, state.globals.registry.version['<']('1.19.10')) : undefined
    if (asks) player.left = { entityId: ridden.entityId, position: { ...player.position } }
    const waves = this.waves.splice(0), [waiting] = waves, flew = ridden?.onGround === false
    this.body.bigWaveRoll = () => waves.shift() ?? Math.random()
    this.waiting = () => waiting ?? Math.random()
    // the player gets off where the vehicle was before it goes on
    const getOff = () => {
      player.riding = undefined
      this.ride(player, true)
    }
    if (getsOff && !this.hopsOff) getOff()
    const framed = this.frames.length > 0
    entities.step(ridden, letGo, framed ? this.frames.shift() : 1, framed)
    if (!getsOff) this.ride(player, false)
    else if (this.hopsOff) getOff()
    if (this.body.vehicle) entities.strengthen(this.body.vehicle)
    if (entities.rules.pulls && this.body.vehicle?.predicted) entities.pull(this.body.vehicle, player.tick, this.body.vehicle !== ridden)
    // for who jumps off the aim assist is cleared only when the server answers within a tick
    if (jumpsOff) player.rideChanged = false
    if (this.jumped === 'told') player.rideChanged = true
    this.jumped = jumpsOff ? 'off' : undefined
    const t = Number(state.player.tick)
    // what the server corrects brings the player back as it was then: what it can do now comes after that
    session.schedule(() => { this.take(state) }, t)
    session.tick(this.body, {
      t,
      control,
      usingItem,
      itemUseStarted,
      fireworkUsed,
      riptideLaunch,
      bedrockYaw: input.camera.yaw,
      bedrockPitch: input.camera.pitch
    })
    const { vehicle } = this.body, owned = this.owns && vehicle?.predicted === true
    if (owned && vehicle !== ridden) entities.stays(vehicle)
    if (vehicle && (owned || !vehicle.predicted) && entities.views.has(vehicle.entityId)) {
      const { x, y, z } = entities.seat(vehicle, this.drawsFrames)
      this.body.pos.set(x, y, z)
    }
    this.hadRocket = this.hasRocket
    player.steers = vehicle?.predicted === true
    player.steered = owned ? steeredBy(vehicle, flew, leap) : undefined
    const was = player.steered && entities.views.get(player.steered.entityId)?.was
    if (was) player.steered!.before = was
    player.paddles = !owned && vehicle?.predicted && state.globals.version.paddles ? paddlesOf(vehicle.boat) : undefined
    entities.predict(player.tick, vehicle)
    if (this.body.bedrock?.flying !== undefined) state.player.abilities.flying = this.body.bedrock.flying
    if (owned) vehicle.predicted = false
    const fields = physics.playerAuthInput(this.body)
    if (owned) vehicle.predicted = true
    for (const { name, params } of this.early.splice(0)) session.handlePacket(name, params)
    state.player.position = fields.position
    state.player.velocity = { x: this.body.vel.x, y: this.body.vel.y, z: this.body.vel.z }
    if (this.body.onGround && !state.player.onGround) state.player.landedOn = physics.standingOn(this.body)
    state.player.onGround = Boolean(this.body.onGround)
    state.player.fallen = this.body.bedrock!.fallDistance
    state.player.own = this.own()
    state.player.inWater = this.body.isInWater === true
    state.player.middle = middleOf(this.body.bedrock!.aabb)
    // from 1.20.0 the eyes sink little by little
    state.player.sunk = this.body.bedrock!.swimming && state.globals.registry.version['<']('1.20.0') ? SWIMS_LOWER : this.body.bedrock!.eyeOffset
    // the input has where the boat is that the player steers: who sits in it looks from its seat
    if (vehicle?.predicted && !owned) state.player.sunk += fields.position.y - f(this.body.pos.y + physics.eyeHeight)
    state.player.enters = this.body.bedrock!.entrySpeed
    if (!startsDry(state)) return fields
    state.player.using = state.player.tapped = undefined
    return { ...fields, input_data: fields.input_data.filter(flag => flag !== 'start_using_item') }
  }

  /** Whether a correction is for the last tick there was: no tick comes after it to do again. */
  private isNewest ({ params }: PacketIn<'correct_player_move_prediction'>): boolean { return this.state!.player.tick < BigInt(params.tick) + 2n }

  private own (): OwnMovement {
    const { sneaking = false, sprinting = false, gliding = false, spinning = false, swimming = false, height } = this.body.bedrock!, { speed = 0, slowness = 0 } = this.body
    const { base, current } = this.body.attributes?.['minecraft:movement'] ?? { base: f(0.1), current: f(0.1) }
    // the engine applies the effects as it moves the player: the attribute is without them, and the sprint comes after them
    const walk = speed || slowness ? base : current
    const fast = f(f(f(f(0.2) * speed) + 1) * walk), slow = f(f(f(f(-0.15) * slowness) + 1) * fast), slowed = walk === current ? slow : f(f(1.3) * slow)
    return { flags: { sneaking, sprinting, gliding, spinAttack: spinning, swimming }, height: f(height!), speed: Math.max(0, slowed) }
  }

  /** Nothing moves the player on its way to another dimension or in a bed, and it touches what it did. */
  private stand ({ player }: ClientState, { camera: { pitch, yaw } }: LatchedInput): AuthInputPhysics {
    this.arrive(player)
    Object.assign(this.body, { bedrockPitch: pitch, bedrockYaw: yaw })
    const fields = this.physics!.playerAuthInput(this.body)
    return { ...fields, position: player.position, delta: { x: 0, y: 0, z: 0 }, input_data: fields.input_data.filter(flag => TOUCHES.has(flag)) }
  }

  private arrive ({ position }: PlayerState): void {
    this.placeEyes(position)
    this.early.length = 0
    this.sent = false
  }

  /** Gets the body on what the state says it rides, or off it. */
  private ride (player: PlayerState, byRider: boolean): void {
    if (player.riding === this.riding) return
    this.riding = player.riding
    const { vehicle } = this.body, entities = this.entities!, physics = this.physics!
    if (vehicle) {
      if (vehicle.predicted) entities.release(vehicle)
      else if (this.low) entities.followBack(vehicle)
      else entities.follow(vehicle, vehicle.controlling)
      physics.dismount(this.body, this.world!, byRider)
      if (this.low) this.body.pos.y -= 0.001
      if (this.hopsOff && byRider) this.hop(vehicle)
      const { x, y, z } = this.body.pos
      if (byRider) player.left = { entityId: vehicle.entityId, position: { x: f(x), y: f(f(y) + f(physics.eyeHeight)), z: f(z) } }
    }
    const next = player.riding && entities.vehicleOf(player.riding)
    if (next) {
      const at = next.predicted ? this.startsAt(next.pos) : undefined
      if (at) next.pos.set(at.x, at.y, at.z)
      next.undrawn = !this.drawsFrames
      next.stood = this.owns && next.predicted && isBoat(next.kind) && this.world!.getBlock({ x: next.pos.x, y: next.pos.y - BOAT_FLOOR - 0.01, z: next.pos.z })?.boundingBox === 'block'
      this.body.vehicle = next
      if (this.sitsStill) this.body.vel.set(0, 0, 0)
    }
    player.rideChanged = vehicle !== undefined || next !== undefined
  }

  /** On 1.16.201 the rider goes 1.6 blocks from where the vehicle goes, up and a bit to where it looks: the higher in the world, the less. */
  private hop (vehicle: EngineVehicle): void {
    const { eyeHeight } = this.physics!, { x, y, z } = this.entities!.goes(vehicle), { yaw, pitch } = this.state!.input.camera
    const turn = f(f(-yaw * f(RADIANS)) - f(Math.PI)), level = f(-sine(f(-pitch * f(RADIANS)), 16384)), east = f(sine(turn) * level), south = f(sine(turn, 16384) * level)
    const up = f(vehicle.pos.y + vehicle.seat.y - eyeHeight + 1.9), length = f(Math.sqrt(f(f(f(east * east) + f(up * up)) + f(south * south)))) / 1.6
    // from the top of a block when it sat above its feet
    const from = vehicle.seat.y > eyeHeight ? y + 1 : y
    this.body.pos.set(f(x + east / length), f(f(from + up / length) - eyeHeight), f(z + south / length))
    this.body.onGround = false
  }

  private take (state: ClientState): void {
    this.body.gameMode = String(state.player.gameMode)
    this.body.autoJump = this.autoJump
    this.takeAbilities(state)
    this.takeEquipment(state)
    this.takeUse(state)
  }

  private takeAbilities ({ player: { abilities: { flying, mayFly, noClip, instantBuild, flySpeed, verticalFlySpeed } } }: ClientState): void {
    Object.assign(this.body, { flying, mayFly, noClip, instabuild: instantBuild, flySpeed, verticalFlySpeed })
  }

  private takeUse ({ player: { using, tapped, tick, rocket, riptide, uniqueId }, entities, globals }: ClientState): void {
    const { body } = this
    // before the server tells of the boost, it lasts until the rocket on the player bursts, from 1.20.0 until a tick after it is gone
    if (!globals.version.movementEffects) {
      const until = globals.registry.version['<']('1.20.0')
      const has = entities.values().some(({ type, metadata, burst }) => type === 'fireworks_rocket' && metadata.get(ROCKET_OWNER) === uniqueId && !(until && burst))
      body.fireworkRocketDuration = has || (this.hadRocket && !until) ? -1 : 0
      this.hasRocket = has
      rocket = false
    }
    Object.assign(body, { usingItem: using !== undefined, itemUseStarted: (using ?? tapped)?.since === tick, fireworkUsed: rocket, riptideLaunch: body.isInWater ? riptide : 0 })
  }

  private takeEquipment ({ inventory }: ClientState): void {
    const [, torso, legs, feet] = [0, 1, 2, 3].map(slot => inventory.at({ container: 'armor', slot }))
    Object.assign(this.body, {
      elytraEquipped: torso?.name === 'elytra',
      leatherBoots: feet?.name === 'leather_boots',
      depthStrider: enchantmentIn(feet?.nbt, Enchantment.DepthStrider),
      soulSpeed: enchantmentIn(feet?.nbt, Enchantment.SoulSpeed),
      swiftSneak: enchantmentIn(legs?.nbt, Enchantment.SwiftSneak)
    })
  }

  private placeEyes (eyes: Vec3): void {
    this.body.pos.set(eyes.x, f(f(eyes.y) - f(this.eyeHeight)), eyes.z)
    this.body.vel.set(0, 0, 0)
  }
}
