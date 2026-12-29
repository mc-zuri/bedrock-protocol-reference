// What the player does with the hand.
import { isDeepStrictEqual } from 'node:util'
import { ActionError } from '../errors.ts'
import type { Client } from './client.ts'
import type { Wait } from './waiter.ts'
import { fish, hookOf } from './fishing.ts'
import { Glides } from './glides.ts'
import { directionTo, goesThrough, intoCell, isBuiltOver, lookedAt, pointsAt, REACH, type Hit } from './crosshair.ts'
import { add, directionOf, faceAlong, faceTowards, middleOf, subtract } from './look.ts'
import { SwingSource, swingArm } from '../protocol/codecs/animate.ts'
import { replacePage } from '../protocol/codecs/book_edit.ts'
import { eating } from '../protocol/codecs/entity_event.ts'
import { lookAtEntity, lookAway } from '../protocol/codecs/interact.ts'
import { clickAir, clickBlock, clickEntity, dropItem, releaseItem, type Told } from '../protocol/codecs/inventory_transaction.ts'
import { kindOfItem, type Item } from '../protocol/items.ts'
import { holdOffhand, selectSlot } from '../protocol/codecs/mob_equipment.ts'
import { pickBlock, pickEntity } from '../protocol/codecs/pick_request.ts'
import { playerSound, wearSound } from '../protocol/codecs/level_sound_event.ts'
import { startSpin, interactBlock, startItemUseOn, stopItemUseOn } from '../protocol/codecs/player_action.ts'
import { BlockFace, Enchantment, type HotbarSlot } from '../protocol/enums.ts'
import { enchantmentIn } from '../protocol/nbt.ts'
import type { PacketsIn, Vec3 } from '../protocol/packets.ts'
import { getUp, saysUp } from '../state/bed.ts'
import { isNewBook } from '../state/book.ts'
import { OFFHAND, own, slotKey, type Place } from '../state/inventory.ts'
import { CHARGED, dropped, isHung, isLiquid, isThrown, shot, takesClick, usedInAir, usedOnBlock, type SlotChange } from '../state/use-item.ts'
import { inHand, isDrink, isFood, startUse } from '../state/using.ts'
import { EYE_HEIGHT } from '../state/player.ts'
import { feet } from './systems/sounds.ts'
import { blockKey, changeBlock, isSolid } from '../state/world.ts'

/** After so many ms two frames have shown what has come: in the recordings a villager is not pointed at after 62, and one is after 68. */
const SHOWN = 65
/** The ms from one block to the next with the use key held: also who stands still or walks waits as who sneaks until two blocks are in a line. */
const REST = { sneaking: 300, standing: 200, moving: 180 }
/** The protocol of 1.20.0: before it the held key says for each block that it starts to use the item, and from there for the first one only. */
const STARTS_ONCE = 589
/** The arm that swings for a block does not start again so many ticks. */
const SWING = 4n
/** The protocol of 1.21.130, from which the hit comes between the two swings. */
const HIT_BETWEEN = 898
/** The protocol of 1.26.30, from which a hit says where the crosshair is on the entity. */
const HIT_SAYS_WHERE = 1001
const HALF_WIDTH = 0.3
/** From where a hook is heard that is cast: before the eyes and below them. */
const CASTS = { far: 0.15, below: 0.3 }
/** Their slot among the armor. */
const BOOTS = 3

/** The use key is held: the block that was built last, the line that it is in, since when the next one waits, and where the player was. */
interface Building { last?: Vec3 | undefined, line?: { face: BlockFace, next: Vec3 }, since: number, from: Vec3, byPress: boolean }

const AXES = ['x', 'y', 'z'] as const

/** The server gives a stack an id of its own when it says it again. */
const alike = (a: Item | undefined, b: Item | undefined): boolean => a === b || (a !== undefined && b !== undefined && isDeepStrictEqual({ ...a, stackId: 0, request: 0 }, { ...b, stackId: 0, request: 0 }))

/** Whether two stacks are of the same item: how much it has worn, its enchantments, or what is written in it do not matter. */
const isSameKind = (a: Item, b: Item): boolean => a.name === b.name && kindOfItem(a) === kindOfItem(b)

/** The player has put another stack there that is not quite the same: the server's answer has given it its id. */
const isSwapped = (item: Item, before: Item): boolean => item.request !== undefined && item.request !== before.request && item.stackId !== before.stackId && !isDeepStrictEqual(item.nbt, before.nbt)

/** From how many degrees on the player has turned: a teleport that keeps the view rounds it. */
const TURNS = 0.01

/** From 1.20.10 a click with a bed names the block that is clicked, and before that the cell above it. */
const BEDS_IN_PLACE = 594

export class Interaction {
  private readonly client: Client
  /** What the server has been told of the hand. */
  private held: { slot: HotbarSlot, item: Item | undefined } = { slot: 0, item: undefined }

  private heldOff: Item | undefined

  /** The entity that the server knows the player to point at. */
  private over: { entityId: bigint, at: Vec3 } | undefined
  private readonly glides = new Glides()

  /** The use key is down on a block, and the cell before it. */
  private pressed: { cell: Vec3, tick?: bigint } | undefined
  /** The use key has gone up while the player sleeps. */
  private lifted = false

  private building: Building | undefined
  /** When the arm last began to swing for a block. */
  private swung: bigint | undefined

  /** The tick before which the client has last said what the player points at. */
  private pointed: bigint | undefined
  /** When it was first seen that a hand has another item. */
  private readonly noticed: { main?: bigint | undefined, off?: bigint | undefined } = {}

  constructor (client: Client) { this.client = client }

  /** Looks at a point by updating camera/look state (sent on the next tick's input, never mid-tick). */
  lookAt (point: Vec3): void { this.client.input.lookAt(point) }

  /**
   * Uses the item in the hand on a block: press, swing, use, and in the next tick release. A block that already is under the crosshair is
   * clicked there, another one in the middle of the face. With `held` the key stays down until `release`, and builds on.
   */
  clickBlock (position: Vec3, face: BlockFace = BlockFace.Up, { source, held = false }: { source?: SwingSource, held?: boolean } = {}): void {
    const { client, client: { state } } = this, front = add(position, directionOf(face)), aimed = lookedAt(state).block
    this.release()
    const item = inHand(state), hangs = item && !item.blockId && !item.name.endsWith('_sign'), cell = hangs && (item.name !== 'bed' || state.globals.version.protocol >= BEDS_IN_PLACE) ? position : front
    // a bucket takes the water that the crosshair goes through
    const wet = isLiquid(state, position) ? intoCell(state, position) : undefined
    let at = middleOf(face)
    if (wet) at = this.pointOn(wet)
    else if (aimed && aimed.face === face && AXES.every(axis => aimed.position[axis] === position[axis])) at = this.pointOn(aimed)
    else this.lookAt(add(position, at))
    // no block goes where the player is: the click fails, and the item is used in the air
    if (item && this.isInTheWay(item, front) && !takesClick(state, position)) { this.useItem({ held }); return }
    // where the block is not known it may open: nothing is used up before the server says so
    const known = client.world.runtimeIdAt(position), block = known ?? 0, opens = known === undefined || takesClick(state, position)
    const { changes, places } = known === undefined ? { changes: [], places: false } : usedOnBlock(state, position)
    const start = startItemUseOn(state, { ...(aimed && wet ? aimed : { position, face }), result: cell })
    if (start) client.send('player_action', start)
    this.swung = state.player.tick
    client.send('animate', swingArm(state.player.entityId, source ?? (places ? SwingSource.Build : SwingSource.Interact)))
    // the server does not take a click that names another block
    this.tell(changes, told => client.send('inventory_transaction', clickBlock(state, { position, face, at, block }, told)))
    // one press of the key is used up by a placement from 1.26.70 only
    if (places && !isHung(item) && state.globals.version.protocol < 2259) client.send('inventory_transaction', clickAir(state))
    this.pressed = { cell, ...(!held && { tick: state.player.tick }) }
    if (held && places) {
      // the next block goes on it, also before the server has said that it is there
      if (item?.blockId) changeBlock(state.world, cell, item.blockId)
      this.holdKey(cell)
    }
    const action = interactBlock(state, { position, face })
    if (action && opens) client.send('player_action', action)
  }

  /** Where on a block the crosshair is, from 0 to 1. */
  private pointOn ({ position, distance }: Pick<Hit, 'position' | 'distance'>): Vec3 {
    const { input: { camera }, player } = this.client.state, eyes = camera.eyes ?? player.position, to = directionTo(camera)
    return { x: eyes.x + to.x * distance - position.x, y: eyes.y + to.y * distance - position.y, z: eyes.z + to.z * distance - position.z }
  }

  /** The use key goes up after a click on a block. With `before`, only when it went down in a tick before that one. */
  release (before?: bigint): void {
    const { client, pressed } = this
    if (before === undefined) this.building = undefined
    if (!pressed || (before !== undefined && (this.lifted || pressed.tick === undefined || pressed.tick >= before))) return
    // the key is not heard until the server has woken the player
    this.lifted = client.state.player.asleep
    if (this.lifted) return
    this.pressed = undefined
    const stop = stopItemUseOn(client.state, { position: pressed.cell })
    if (stop) client.send('player_action', stop)
  }

  /** Internal: the key that went up while the player slept. */
  liftKey (): void { if (this.lifted) this.release() }

  private holdKey (last?: Vec3): void {
    const { client, client: { state: { player: { position } } } } = this
    this.building = { last, since: last ? client.time() : -Infinity, from: position, byPress: last !== undefined }
  }

  /** Internal: the use key is held, and what is in the hand is not in use. */
  get isTrying (): boolean { return this.building !== undefined && !this.client.state.player.using }

  /**
   * Internal: with the use key held, tries to build at the crosshair. Who walks builds on from the last block, the way they go. Two blocks
   * side by side make a line: then only its next cell is built, while the crosshair goes through it. The cell has to be free of the player.
   */
  build (): void {
    const { client, client: { state, state: { player, world } }, building } = this, item = inHand(state), now = client.time()
    if (!building) return
    const { last, line, since, from, byPress } = building, moved = subtract(player.position, from), goes = Math.hypot(moved.x, moved.y, moved.z)
    building.from = player.position
    // faster than 5 blocks a second it is the time for 0.9 of a block, but outside creative not under 100 ms
    const moving = Math.max(player.gameMode === 'creative' ? 0 : 100, Math.min(REST.moving, 900 / (goes * 20)))
    const rest = player.flags.sneaking || (item?.blockId && !line) ? REST.sneaking : goes ? moving : REST.standing
    const { block: aimed } = lookedAt(state)
    if (!item || !this.isTrying || now - since < rest) return
    let position: Vec3, face: BlockFace
    if (line) {
      // whether it still goes on is of a frame before the one that it is built in, which is up to a tick older
      const before = state.input.camera.eyes && player.past.get(player.tick - 2n)?.position
      if (!goesThrough(state, line.next, aimed?.distance, before)) return
      face = line.face
      position = subtract(line.next, directionOf(face))
    } else {
      if (!aimed || takesClick(state, aimed.position)) return
      const walks = last && item.blockId && goes > 0.1
      position = walks && !player.flags.sneaking ? last : aimed.position
      face = walks ? faceAlong(moved) : aimed.face
    }
    const on = client.world.runtimeIdAt(position)
    // the server has said that the block to build on is not there: its own cell is built
    const gone = on !== undefined && isBuiltOver(world, on), cell = gone ? position : add(position, directionOf(face)), there = client.world.runtimeIdAt(cell)
    // before 1.18.0 the client waits until it is there again
    if (gone && state.globals.version.protocol < 475) return
    if (gone) face = BlockFace.Up
    // what the client takes for the last block then is the cell above it
    const built = gone ? add(cell, directionOf(face)) : cell
    const at = this.pointOn({ distance: REACH, ...aimed, position }), isFree = there === undefined || !isSolid(world, there)
    const fails = item.blockId && isFree && !this.isInTheWay(item, cell) ? undefined : 'failure' as const
    const click = (told?: Told) => { client.send('inventory_transaction', clickBlock(state, { position, face, at, block: client.world.runtimeIdAt(position)! }, told, fails, 'simulation_tick')) }
    if (fails || !item.blockId) {
      click()
      // a try that fails uses an id up too
      state.requests.lastLegacy -= 2
      return
    }
    // on 1.19.0 the block that begins a line is named as the one that is clicked too
    const itself = !line && (gone || (last !== undefined && state.globals.version.protocol < 534))
    const start = this.pressed && state.globals.version.protocol >= STARTS_ONCE ? undefined : startItemUseOn(state, { position: itself ? built : position, result: built, face })
    if (start) client.send('player_action', start)
    if (this.swung === undefined || player.tick - this.swung >= SWING) {
      this.swung = player.tick
      client.send('animate', swingArm(player.entityId, SwingSource.Build))
    }
    this.tell(usedOnBlock(state, position).changes, click)
    changeBlock(world, cell, item.blockId)
    this.pressed = { cell: built }
    const beside = last && !player.flags.sneaking ? line?.face ?? faceTowards(last, cell) : undefined
    const next = beside === undefined ? undefined : line && blockKey(line.next) !== blockKey(cell) ? line.next : add(cell, directionOf(beside))
    // the block that makes the line counts as one of it, but not after a block of the press: measured in the recordings
    const due = since + (next && !byPress && !player.flags.sneaking ? moving : rest)
    this.building = {
      last: built, since: goes ? Math.max(due, now - REST.moving) : now, from: player.position, byPress,
      ...(next && { line: { face: beside!, next } })
    }
  }

  private isInTheWay ({ blockId }: Item, cell: Vec3): boolean { return Boolean(blockId) && isSolid(this.client.state.world, blockId!) && this.isIn(cell) }

  /** Whether the player's body is in a cell. */
  private isIn (cell: Vec3): boolean {
    const { position: { x, y, z }, flags } = this.client.state.player, feet = y - EYE_HEIGHT
    return x + HALF_WIDTH > cell.x && x - HALF_WIDTH < cell.x + 1 && z + HALF_WIDTH > cell.z && z - HALF_WIDTH < cell.z + 1 &&
      feet + (flags.sneaking ? 1.5 : 1.8) > cell.y && feet < cell.y + 1
  }

  /** Lies down in a bed, and waits until the server has the player in it: it says why when it has not. */
  sleep (bed: Vec3, wait?: Wait): Promise<void> { return this.client.turns.take(turn => this.lieDown(bed, turn), wait) }

  private async lieDown (bed: Vec3, wait: Wait): Promise<void> {
    const { client, client: { chat: { messages }, state: { player } } } = this, { sleeps } = player, from = messages.length
    if (player.bed) throw new ActionError('not_possible', 'The player sleeps already')
    this.clickBlock(bed)
    await client.until(() => {
      const refusal = messages.slice(from).map(({ message }) => /tile\.bed\.(?!respawnSet)\w+/.exec(message)?.[0]).find(Boolean)
      if (refusal) throw new ActionError('refused', `The player cannot sleep: ${refusal}`)
      return player.sleeps > sleeps
    }, 'the player to lie in the bed', wait)
  }

  /** Gets up before the night is over. */
  wake (): void {
    const { state, state: { player } } = this.client
    if (!player.bed) throw new ActionError('not_possible', 'The player does not sleep')
    getUp(state)
    saysUp(state)
  }

  /** Casts the rod in the hand, waits for a fish and pulls it out: gives what was caught, or undefined when it got away. */
  fish (wait?: Wait): Promise<Item | undefined> { return this.client.turns.take(turn => fish(this.client, turn), wait) }

  /** Throws one of the item in the hand away, or all. */
  drop (all = false): void {
    const { client, client: { state } } = this, item = inHand(state)
    if (!item) return
    client.send('animate', swingArm(state.player.entityId, SwingSource.DropItem))
    this.tell(dropped(state, all), told => client.send('inventory_transaction', dropItem(state, all ? item : { ...item, count: 1 }, told)))
  }

  /** Internal: sends a use with what it does to the slots, and does it. */
  tell (changes: SlotChange[], send: (told: Told) => void): void {
    const { requests, inventory } = this.client.state, id = requests.lastLegacy - 2
    send({ id, changes })
    if (!changes.length) return
    if (changes.some(({ after }) => after)) requests.lastLegacy = id
    inventory.apply(changes.map(({ place, after }) => [slotKey(place), after]))
  }

  clickEntity (entityId: bigint): void {
    const { client } = this, target = client.state.entities.get(entityId)
    if (this.over?.entityId === entityId) { client.send('inventory_transaction', clickEntity(client.state, entityId, 'interact', this.over.at)); return }
    if (target) this.lookAt(target.position)
    client.send('interact', lookAtEntity(entityId))
    this.over = { entityId, at: target?.position ?? client.state.player.position }
    client.send('inventory_transaction', clickEntity(client.state, entityId))
  }

  /** Asks for the item of what is under the crosshair, as the middle mouse button does. With `data` for its contents too. */
  pick ({ data = false }: { data?: boolean } = {}): void {
    const { client, client: { state } } = this, uniqueId = this.over && state.entities.get(this.over.entityId)?.uniqueId, { block } = lookedAt(state)
    if (uniqueId !== undefined) client.send('entity_pick_request', pickEntity(uniqueId, data))
    else if (block) client.send('block_pick_request', pickBlock(block.position, data))
  }

  /** Hits an entity with what is in the hand. The arm swings for the key and for the hit. */
  attack (entityId: bigint): void {
    const { client, client: { state, state: { globals: { version: { protocol, playerSounds } } } } } = this, target = state.entities.get(entityId)
    const swing = () => { client.send('animate', swingArm(state.player.entityId, SwingSource.Attack)) }
    const at = this.over?.entityId === entityId ? this.over.at : target?.position
    swing()
    if (protocol < HIT_BETWEEN) swing()
    if (target && playerSounds.attacks) {
      const { position: { x, y, z }, metadata } = target
      const height = Number(metadata.get('boundingbox_height') ?? 0) * Number(metadata.get('scale') ?? 1)
      client.send('level_sound_event', playerSound('AttackStrong', { x, y: y + height / 2, z }, -1, playerSounds.named))
    }
    client.send('inventory_transaction', clickEntity(state, entityId, 'attack', protocol >= HIT_SAYS_WHERE ? at : undefined))
    if (protocol >= HIT_BETWEEN) swing()
  }

  /** Uses the item in the hand in the air: it wears armor, for example. A use that lasts, such as eating, starts with the next input. With `held` the key stays down until `release`: a block is built where that becomes possible. */
  useItem ({ held = false }: { held?: boolean } = {}): void {
    const { client, client: { state, state: { player } } } = this, { block: aimed } = lookedAt(state)
    // it is tried on the block under the crosshair first
    if (aimed && inHand(state)) {
      const { position, face } = aimed
      client.send('inventory_transaction', clickBlock(state, { position, face, at: this.pointOn(aimed), block: client.world.runtimeIdAt(position)! }, undefined, 'failure'))
    }
    if (inHand(state)?.name === 'firework_rocket' && player.flags.gliding) {
      player.rocket = true
      client.send('animate', swingArm(player.entityId, SwingSource.UseItem))
    }
    if (inHand(state)?.name === 'fishing_rod') {
      if (state.globals.version.playerSounds.casts && !hookOf(state)) client.send('level_sound_event', playerSound('Throw', this.handOfRod(), -1, state.globals.version.playerSounds.named))
      client.send('animate', swingArm(player.entityId, SwingSource.UseItem))
    }
    if (isThrown(inHand(state))) client.send('animate', swingArm(player.entityId, SwingSource.ThrowItem))
    if (isNewBook(inHand(state))) for (const page of [0, 1]) client.send('book_edit', replacePage(player.selected, page, ''))
    const changes = usedInAir(state), worn = changes.find(({ place }) => place.container === 'armor')
    if (worn?.after && state.globals.version.playerSounds.wears) {
      client.send('level_sound_event', playerSound(wearSound(worn.after.name), worn.place.slot === BOOTS ? { ...player.position, y: feet(player.position.y) } : player.middle, -1, true))
    }
    this.tell(changes, told => client.send('inventory_transaction', clickAir(state, told)))
    startUse(state)
    if (held && !this.building) this.holdKey()
  }

  /** From where the rod in the hand is heard. */
  private handOfRod (): Vec3 {
    const { player: { position: { x, y, z } }, input: { camera: { yaw } } } = this.client.state, to = directionTo({ pitch: 0, yaw })
    return { x: x + to.x * CASTS.far, y: y - CASTS.below, z: z + to.z * CASTS.far }
  }

  /** Lets the item go that is in use: a bow shoots, and who eats stops. */
  releaseItem (): void {
    const { client: { state, state: { player } } } = this, { using } = player
    if (using?.item.name === 'trident' && player.tick - using.since >= CHARGED) player.riptide = enchantmentIn(inHand(state)?.nbt, Enchantment.Riptide)
    const spin = player.riptide > 0 && player.inWater ? startSpin(state) : undefined
    if (spin) this.client.send('player_action', spin)
    this.tell(shot(state), told => this.client.send('inventory_transaction', releaseItem(state, told)))
    player.tapped = using?.since === player.tick ? using : undefined
    player.using = undefined
  }

  /** Eats or drinks what is in the hand, and waits until the server has used it up: it does not when the player is not hungry. */
  consume (wait?: Wait): Promise<void> { return this.client.turns.take(turn => this.useUp(turn), wait) }

  private async useUp ({ ticks, signal }: Wait): Promise<void> {
    const { client, client: { state: { player, inventory } } } = this, place = own(player.selected), item = inventory.at(place)
    if (!item || !(isFood(item) || isDrink(item))) throw new ActionError('not_possible', 'There is nothing to eat or drink in the hand')
    this.useItem()
    const { using } = player
    await client.until(() => {
      const now = inventory.at(place)
      // in creative nothing is used up
      return now?.name !== item.name || now.count < item.count || (player.gameMode === 'creative' && !player.using)
    }, `${item.name} to be used up`, { ticks: ticks ?? Number(using!.until! - using!.since) + client.limits.answer, signal })
  }

  /** Internal: who eats says so, from the seventh tick on. */
  eat (): void {
    const { client, client: { state: { player, player: { using, tick }, globals } } } = this
    if (!using || !isFood(using.item)) return
    // until 1.19.0 an input later
    const ticks = tick - using.since - (globals.version.protocol < 534 ? 1n : 0n)
    if (ticks >= 7n && ticks % 4n === 3n) client.send('entity_event', eating(player.entityId, globals, using.item))
  }

  private pointsAt (): ReturnType<typeof pointsAt> {
    const { client } = this
    return pointsAt(client.state, (id, entity) => client.physics?.shownAt?.(id) ?? this.glides.where(id, entity))
  }

  /** The entities that have come since the last tick, and when. */
  private readonly came = new Map<bigint, number>()
  /** Where the player looked when it last pointed. */
  private looked: { pitch: number, yaw: number } | undefined

  /** Internal: when an entity has come, which is before the tick that it is handled in. */
  comes ({ runtime_id: id, runtime_entity_id: old = id }: PacketsIn['add_entity']): void {
    if (old !== undefined) this.came.set(BigInt(old), this.client.time())
  }

  /** Internal: before the input the player points at an entity that has just come if a frame has shown it: the others wait until after the input. */
  pointAtNew (): void {
    const { client, came } = this, found = came.size ? this.pointsAt() : undefined, since = found && came.get(found.entityId)
    came.clear()
    if (since !== undefined && client.time() - since >= SHOWN) this.point()
  }

  /** Internal: says which entity the player points at, when that has changed. */
  point (): void {
    const { client, over } = this
    this.glides.step(client.state.entities)
    const { state, state: { player: { tick } } } = client, found = this.pointsAt(), { pitch, yaw } = state.input.camera
    this.looked = { pitch, yaw }
    // a player who has just come is pointed at a tick later, and until then at nothing
    const aimed = found && state.entities.get(found.entityId)
    if (aimed?.type === 'minecraft:player' && aimed.since === tick - 1n) {
      this.over = undefined
      client.send('interact', lookAway())
      return
    }
    this.over = found
    if (found?.entityId === over?.entityId) return
    client.send('interact', found ? lookAtEntity(found.entityId, found.at) : lookAway())
    this.pointed = client.state.player.tick
  }

  /** Internal: the server says that the player's arm swings, as when an entity takes a click: the client says it back. */
  swings (source: string | undefined): void {
    if (source) this.client.send('animate', swingArm(this.client.state.player.entityId, source as SwingSource))
  }

  /** Internal: the server has said something of these entities. When the player points at one, and has not looked away since, the client says so again. */
  heard (entities: ReadonlySet<bigint>): void {
    const { over, looked, client: { state: { input: { camera: { pitch, yaw } } } } } = this
    if (!over || !entities.has(over.entityId)) return
    if ((looked && Math.hypot(looked.pitch - pitch, looked.yaw - yaw) < TURNS) || this.pointsAt()?.entityId === over.entityId) this.client.send('interact', lookAtEntity(over.entityId, over.at))
  }

  /** Says what is in the off hand when that has changed. */
  private holdOff (): void {
    const { client, client: { state } } = this, item = state.inventory.at(OFFHAND)
    if (!this.maySay('off', OFFHAND, !alike(item, this.heldOff)) || alike(item, this.heldOff)) return
    this.heldOff = item
    client.send('mob_equipment', holdOffhand(state))
  }

  /** Takes a hotbar slot into the hand. */
  select (slot: HotbarSlot): void {
    this.client.state.player.selected = slot
    this.hold()
  }

  /** Internal: says what is in the hand when it has changed: another slot, or another item in it. */
  hold (): void {
    this.holdMain()
    this.holdOff()
  }

  /** What a click on a screen has done to a hand the server has to say first, and until 1.19.0 the client says another item an input later. */
  private maySay (hand: 'main' | 'off', place: Place, changed: boolean): boolean {
    const { client: { stacks, state: { player: { tick }, globals: { version } } }, noticed } = this, open = stacks.isOpen(place)
    if (open || !changed) noticed[hand] = undefined
    return !open && (!changed || version.protocol >= 534 || tick > (noticed[hand] ??= tick))
  }

  private holdMain (): void {
    const { client, client: { state }, held } = this, { selected: slot } = state.player, item = inHand(state)
    if (!this.maySay('main', { container: 'hotbar', slot }, slot === held.slot && !alike(item, held.item))) return
    if (slot === held.slot && alike(item, held.item)) return
    const { item: before } = held
    this.held = { slot, item }
    this.noticed.main = undefined
    // an item that only wears, or a stack that grows, does not change what the player points at, and it is not said twice
    if (this.pointed !== state.player.tick && !(item && before && isSameKind(item, before) && !isSwapped(item, before))) client.send('interact', this.over ? lookAtEntity(this.over.entityId, this.over.at) : lookAway())
    client.send('mob_equipment', selectSlot(state, slot))
  }
}
