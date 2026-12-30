// The player: how it is, and what it does. What gives a promise is done when that is resolved; the rest is only sent.
import { Builder, type BuildOptions, type BuildResult } from '../build/builder.ts'
import type { Structure } from '../build/structure.ts'
import { ActionError } from '../errors.ts'
import type { Client } from './client.ts'
import { Digger } from './digging.ts'
import { REACH } from './crosshair.ts'
import { eatWhenHungry, type EatOptions } from './eating.ts'
import { fish } from './fishing.ts'
import { Gear, placeOf } from './gear.ts'
import { BOOK, putBook, takeBook } from './lectern.ts'
import { mendElytras, type MendOptions, type MendResult } from './mending.ts'
import { add, directionOf } from './look.ts'
import { nameOfCraft } from './recipes.ts'
import type { Wait } from './waiter.ts'
import { Walker, type GotoOptions } from './walking.ts'
import { SwingSource } from '../protocol/codecs/animate.ts'
import { askRespawn } from '../protocol/codecs/respawn.ts'
import { creditsSeen } from '../protocol/codecs/show_credits.ts'
import { BlockFace, type HotbarSlot } from '../protocol/enums.ts'
import type { Item } from '../protocol/items.ts'
import type { Vec3 } from '../protocol/packets.ts'
import type { CraftOptions } from '../screens/crafting.ts'
import { MissingItemsError } from '../state/craft-plan.ts'
import { own, type Match, type Stack } from '../state/inventory.ts'
import { feetOf, type ActiveEffect } from '../state/player.ts'
import type { Equipment, EquipmentSlot } from '../state/state.ts'
import type { Recipe } from '../state/recipes.ts'
import { isDrink, isFood } from '../state/using.ts'
import { blockKey } from '../state/world.ts'

const SLOTS: readonly EquipmentSlot[] = ['mainhand', 'offhand', 'head', 'chest', 'legs', 'feet']

/** The face of a block that is clicked. */
export interface OnFace extends Wait { face?: BlockFace }

/** How near it is enough to get. */
export interface Nearby extends Wait { range?: number }

export class Player {
  private readonly client: Client
  private readonly digger: Digger
  private readonly gear: Gear
  private walker: Walker | undefined

  constructor (client: Client) {
    this.client = client
    this.digger = new Digger(client)
    this.gear = new Gear(client)
  }

  // How it is, by the names of the server's attributes

  private attribute (name: string): number | undefined { return this.client.state.player.attributes.get(`minecraft:${name}`) }
  private metadata (key: string): number | undefined {
    const value = this.client.state.player.metadata.get(key)
    return typeof value === 'number' ? value : undefined
  }

  /** Of the feet, as those of the entities. */
  get position (): Vec3 { return feetOf(this.client.state.player) }
  /** Up to 20; undefined until the server has said it, as all of these. */
  get health (): number | undefined { return this.attribute('health') }
  get absorption (): number | undefined { return this.attribute('absorption') }
  /** Up to 20. */
  get food (): number | undefined { return this.attribute('player.hunger') }
  get saturation (): number | undefined { return this.attribute('player.saturation') }
  get level (): number | undefined { return this.attribute('player.level') }
  /** How much of the next level there is, from 0 to 1. */
  get experience (): number | undefined { return this.attribute('player.experience') }
  /** The ticks of air that are left under water: up to `maxAir`. */
  get air (): number | undefined { return this.metadata('air') }
  get maxAir (): number | undefined { return this.metadata('max_airdata_max_air') }
  get isDead (): boolean { return this.client.state.player.dead !== undefined }
  get isSleeping (): boolean { return this.client.state.player.bed !== undefined }
  /** By their numbers. */
  get effects (): ReadonlyMap<number, ActiveEffect> { return this.client.state.player.effects }
  /** Of the hotbar. */
  get selected (): HotbarSlot { return this.client.state.player.selected }
  /** What it holds and wears. */
  get equipment (): Equipment {
    return Object.fromEntries(SLOTS.flatMap(slot => { const item = this.client.inventory.at(placeOf(this.selected, slot)); return item ? [[slot, item]] : [] }))
  }

  // Looks and clicks: only sent

  lookAt (point: Vec3): void { this.client.input.lookAt(point) }
  /** Takes a hotbar slot into the hand. */
  select (slot: HotbarSlot): void { this.client.internals.interaction.select(slot) }
  /** Clicks a block with what is in the hand. With `held` the key stays down until `stopUsing`: it builds on, on the way that the player goes or looks. */
  clickBlock (position: Vec3, face?: BlockFace, { held = false }: { held?: boolean } = {}): void { this.client.internals.interaction.clickBlock(position, face, { held }) }
  clickEntity (entityId: bigint): void { this.client.internals.interaction.clickEntity(entityId) }
  /** Hits an entity with what is in the hand. */
  attack (entityId: bigint): void { this.client.internals.interaction.attack(entityId) }
  /** Uses the item in the hand in the air. With `held` a block is built as soon as there is a place for it, until `stopUsing`. */
  useItem ({ held = false }: { held?: boolean } = {}): void { this.client.internals.interaction.useItem({ held }) }
  /** Lets the item go that is in use: a bow shoots, and who eats stops. */
  releaseItem (): void { this.client.internals.interaction.releaseItem() }
  /** Lets go of the key that `held` keeps down, and of the item that is in use. */
  stopUsing (): void {
    const { internals: { interaction }, state } = this.client
    interaction.release()
    if (state.player.using) interaction.releaseItem()
  }

  // Ways

  /**
   * Walks, jumps and swims to a block, or to within `range` blocks of it, and waits until the player stands there. It goes around lava, fire and
   * falls of more than 3 blocks, digs, builds, opens doors, takes a boat, flies and glides only when it may. Beyond what the server has sent of the world it goes as far as that sends more. The event
   * `pathChange` tells its way.
   */
  goto (to: Vec3, { ticks, signal, ...how }: GotoOptions = {}): Promise<void> {
    return this.client.internals.turns.take(wait => (this.walker ??= new Walker(this.client)).walk(to, { ...how, ...wait }), { ticks, signal })
  }

  /**
   * Goes after an entity, and stays within `range` blocks of it: 2 when it is not given. Where there is no way now it tries again. The promise is
   * resolved when the entity is no longer there, as when it has died; a signal ends it before.
   */
  follow (entityId: bigint, { ticks, signal, ...how }: GotoOptions = {}): Promise<void> {
    return this.client.internals.turns.take(wait => (this.walker ??= new Walker(this.client)).follow(entityId, { ...how, ...wait }), { ticks, signal })
  }

  // Blocks

  /** The ticks that a block takes with what is in the hand, as the player is now: 0 is at once, and Infinity never. */
  digTime (position: Vec3): number { return this.digger.time(position) }
  /** Whether the player can break a block from where it is. */
  canDig (position: Vec3): boolean { return this.digger.can(position) }
  /** Breaks a block with what is in the hand, and waits until it is gone. */
  dig (position: Vec3, { face = BlockFace.Up, ...limit }: OnFace = {}): Promise<void> { return this.client.internals.turns.take(wait => this.digger.dig(position, face, wait), limit) }
  /** Lets go of the block that `dig` breaks: that promise is rejected. */
  stopDigging (): void { this.digger.stop() }
  /** Places the block in the hand against a face of another one, and gives where it is. */
  place (against: Vec3, { face = BlockFace.Up, ...limit }: OnFace = {}): Promise<Vec3> { return this.client.internals.turns.take(wait => this.builds(against, face, wait), limit) }

  /**
   * Builds what a structure says, with what the player has and what lies in the `chests`: `build(Structure.read(file), { at })`. It clears what is
   * in the way, puts each block as it is in the structure, and takes its scaffold away in the end. A build that has been stopped goes on when it is asked for again.
   * Without chests it begins only when nothing is missing, else the `MissingItemsError` says what. Gives what it has left out, and why.
   */
  build (structure: Structure, options: BuildOptions): Promise<BuildResult> { return new Builder(this.client, this.walker ??= new Walker(this.client), structure, options).run() }

  private async builds (against: Vec3, face: BlockFace, wait: Wait): Promise<Vec3> {
    const { client, client: { world } } = this
    // grass and water give way to the block
    const places = [add(against, directionOf(face)), against], before = places.map(place => world.runtimeIdAt(place))
    client.internals.interaction.clickBlock(against, face, { source: SwingSource.Build })
    return await client.until(() => places.find((place, i) => world.runtimeIdAt(place) !== before[i]), `a block at ${blockKey(places[0]!)}`, wait)
  }

  // Items

  /** Takes an item into the hand or the off hand, or wears it: `equip('iron_helmet', 'head')`. What was there goes where the item was. While a chest or a workstation is open it is only for the hand. The server may select the slot from before again, when it has just picked something up for the player. */
  equip (match: Match, to: EquipmentSlot = 'mainhand', limit?: Wait): Promise<void> { return this.client.internals.turns.take(wait => this.gear.wear(match, to, wait), limit) }
  /** Takes the best tool for a block into the hand, and gives what is there then: the fastest of those that get out what the block drops. */
  equipBestTool (position: Vec3, limit?: Wait): Promise<Item | undefined> {
    return this.client.internals.turns.take(async wait => {
      const best = this.digger.bestTool(position)
      if (best) await this.gear.wear(item => item === best.item, 'mainhand', wait)
      return this.equipment.mainhand
    }, limit)
  }
  /** Puts what is in a hand, or worn, into an empty slot of the player, and gives it with that slot; undefined when nothing was there. */
  unequip (from: EquipmentSlot = 'mainhand', limit?: Wait): Promise<Stack | undefined> { return this.client.internals.turns.take(wait => this.gear.takeOff(from, wait), limit) }
  /** Throws items away, from as many stacks as it takes: all of them without a count. */
  toss (match: Match, count?: number, limit?: Wait): Promise<void> { return this.client.internals.turns.take(wait => this.gear.throwAway(match, wait, count), limit) }
  /** Eats or drinks what is in the hand, and waits until the server has used it up: it does not when the player is not hungry. */
  consume (limit?: Wait): Promise<void> { return this.client.internals.turns.take(wait => this.useUp(wait), limit) }
  /** From now on it eats what it has when it gets hungry, while it does nothing else: not in the middle of `goto`. Gives a function that ends it. */
  eatWhenHungry (options: EatOptions = {}): () => void { return eatWhenHungry(this.client, this.gear, wait => this.useUp(wait), options) }
  /** Puts a book that the player has on a lectern, and waits until it lies there. */
  putBook (lectern: Vec3, match: Match = BOOK, limit?: Wait): Promise<void> { return this.client.internals.turns.take(wait => putBook(this.client, this.gear, lectern, match, wait), limit) }
  /** Hits a lectern, and waits until its book falls to the ground. */
  takeBook (lectern: Vec3, limit?: Wait): Promise<void> { return this.client.internals.turns.take(wait => takeBook(this.client, this.digger, lectern, wait), limit) }
  /**
   * Repairs the elytras with Mending that the player has: puts on one after the other, and throws bottles o' enchanting at its feet, those that it has or
   * some of a `chest` within reach. With `farm` it waits for experience when it has none. The last one stays on. It ends when all are whole or nothing more comes.
   */
  mendElytras ({ ticks, signal, ...how }: MendOptions = {}): Promise<MendResult> { return this.client.internals.turns.take(wait => mendElytras(this.client, this.gear, { ...how, ...wait }), { ticks, signal }) }
  /** Casts the rod in the hand, waits for a fish and pulls it out: gives what was caught, or undefined when it got away. */
  fish (limit?: Wait): Promise<Item | undefined> { return this.client.internals.turns.take(wait => fish(this.client, wait), limit) }

  private async useUp ({ ticks, signal }: Wait): Promise<void> {
    const { client, client: { state: { player, inventory } } } = this, place = own(player.selected), item = inventory.at(place)
    if (!item || !(isFood(item) || isDrink(item))) throw new ActionError('not_possible', 'There is nothing to eat or drink in the hand')
    client.internals.interaction.useItem()
    const { using } = player
    await client.until(() => {
      const now = inventory.at(place)
      // in creative nothing is used up
      return now?.name !== item.name || now.count < item.count || (player.gameMode === 'creative' && !player.using)
    }, `${item.name} to be used up`, { ticks: ticks ?? Number(using!.until! - using!.since) + client.limits.answer, signal })
  }

  /**
   * Crafts at least so many of an item, or of what a recipe makes, and before it all that it takes: planks and sticks for a pickaxe. Gives how
   * many it has made. When something is missing it does nothing, and the `MissingItemsError` says what; `client.recipes.plan` tells it
   * without an error. It opens the player's own screen, or the crafting table at `table`, else the nearest within reach, and closes it.
   */
  craft (what: Match | Recipe, count = 1, { table, grid, ...limit }: CraftOptions & { table?: Vec3 | undefined } = {}): Promise<number> {
    return this.client.internals.turns.take(async wait => {
      const { client, client: { state: { screen } } } = this, { missing, needsTable } = client.recipes.plan(what, count), name = nameOfCraft(what)
      if (missing.length) throw new MissingItemsError(`${count} ${name}`, missing)
      const open = screen.window?.type
      if (open === 'workbench' || (open === 'inventory' && !needsTable)) return await client.screen(open === 'inventory' ? open : 'crafting_table').craft(what, count, { grid, ...wait })
      const at = needsTable ? table ?? client.world.findBlock('crafting_table', { distance: REACH })?.position : undefined
      if (needsTable && !at) throw new ActionError('not_possible', `${name} needs a crafting table, and none is within reach`)
      const opened = at ? await client.openBlock(at, 'crafting_table', wait) : await client.openInventory(wait)
      try { return await opened.craft(what, count, { grid, ...wait }) } finally { await client.internals.screens.leave() }
    }, limit)
  }

  // Sleep and death

  /** Lies down in a bed, and waits until the server has the player in it: it says why when it has not. */
  sleep (bed: Vec3, limit?: Wait): Promise<void> { return this.client.internals.turns.take(wait => this.lieDown(bed, wait), limit) }

  private async lieDown (bed: Vec3, wait: Wait): Promise<void> {
    const { client, client: { chat: { messages }, state: { player } } } = this, { sleeps } = player, from = messages.length
    if (player.bed) throw new ActionError('not_possible', 'The player sleeps already')
    client.internals.interaction.clickBlock(bed)
    await client.until(() => {
      const refusal = messages.slice(from).map(({ message }) => /tile\.bed\.(?!respawnSet)\w+/.exec(message)?.[0]).find(Boolean)
      if (refusal) throw new ActionError('refused', `The player cannot sleep: ${refusal}`)
      return player.sleeps > sleeps
    }, 'the player to lie in the bed', wait)
  }

  /** Gets up before the night is over. */
  wake (): void { this.client.internals.interaction.wake() }

  /** Asks for the respawn, as the button of the death screen does. */
  respawn (): void {
    const { client, client: { state, state: { player } } } = this
    if (player.dead !== 'dead') throw new ActionError('not_possible', 'The player is not dead')
    player.dead = 'asked'
    client.send('respawn', askRespawn(state))
  }

  /** The credits after the End are shown: until the player leaves them the server does not bring it home, and answers no screen. */
  get seesCredits (): boolean { return this.client.state.player.credits === 'shown' }

  /** Leaves the credits that come after the End. */
  leaveCredits (): void {
    const { client, client: { state, state: { player } } } = this
    if (player.credits !== 'shown') throw new ActionError('not_possible', 'No credits are shown')
    player.credits = 'seen'
    client.send('show_credits', creditsSeen(state))
  }
}
