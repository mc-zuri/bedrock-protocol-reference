// The mouse on the open screen: what it does is sent at once, as the vanilla client sends it.
import { ActionError } from '../errors.ts'
import { changesNothing, levelsFor, materialsUsed } from '../actions/anvil.ts'
import { allocate } from '../actions/craft.ts'
import { locksMap } from '../actions/cartography.ts'
import { isBundle } from '../actions/bundle.ts'
import type { Button } from '../actions/click.ts'
import { grindsNothing } from '../actions/grindstone.ts'
import { draftOf, type ActionArgs, type ActionName } from '../actions/index.ts'
import { LOOM_PATTERNS } from '../actions/loom.ts'
import { CARTOGRAPHY, cellsOf, GRINDSTONE, isFurnace, isStore, lentTo, SMITHING, STONECUTTER, stationSlots, TRADE } from '../actions/slots.ts'
import { offersOf, paid } from '../actions/trading.ts'
import type { Client } from './client.ts'
import type { Window } from '../state/screen.ts'
import { SwingSource, swingArm } from '../protocol/codecs/animate.ts'
import { anvilDamage } from '../protocol/codecs/anvil_damage.ts'
import { containerClose } from '../protocol/codecs/container_close.ts'
import { cursorDrag } from '../protocol/codecs/serverbound_cursor_item_drag.ts'
import { lecternPage } from '../protocol/codecs/lectern_update.ts'
import { structureBlock } from '../protocol/codecs/structure_block_update.ts'
import { lockedCopy } from '../protocol/codecs/maps.ts'
import { experienceOrb } from '../protocol/codecs/spawn_experience_orb.ts'
import { toggleCrafterSlot } from '../protocol/codecs/toggle_crafter_slot_request.ts'
import { payLevels } from '../protocol/codecs/entity_event.ts'
import { filterText } from '../protocol/codecs/filter_text.ts'
import { chooseStone } from '../protocol/codecs/serverbound_stonecutter_set_recipe.ts'
import type { PlayerSlot } from '../protocol/enums.ts'
import { kindOfItem, type Item } from '../protocol/items.ts'
import { longIn, numberIn } from '../protocol/nbt.ts'
import type { Vec3 } from '../protocol/packets.ts'
import { Draft, sameItem } from '../state/draft.ts'
import { cellsFor, recipeInGrid } from '../state/grid.ts'
import { CURSOR, isOwn, own, slotKey, type Place } from '../state/inventory.ts'
import { bookChoice } from '../state/recipe-book.ts'
import { findRecipe, stoneRecipes, type Recipe } from '../state/recipes.ts'

/** The recipes whose results only the game knows, by their UUIDs: for more of the same the client goes on with them. */
const FOR_MORE: Readonly<Record<string, string>> = {
  firework_rocket: '00000000-0000-0000-0200-000000000000',
  firework_star: '00000000-0000-0000-0200-000000000000',
  decorated_pot: '4e4a2ec4-2a74-5a68-5b8e-c93fb85eea88',
  empty_map: '4b43944b-9422-cdae-2793-2cbb99446786'
}
/** Not for a map made from paper, nor from 1.20.10 for a star with an ink sac: those recipes do not take that. */
const goesOn = ({ ingredients }: Recipe, protocol: number): boolean => !ingredients.some(of => of.type === 'item' && ((of.name === 'paper' && ingredients.length === 9) || (of.name === 'ink_sac' && protocol >= 594)))
const INPUT = slotKey(STONECUTTER.input)
const PLAYER = Array.from({ length: 36 }, (_, slot) => own(slot as PlayerSlot))

/** The button is down and spreads what was on the cursor. */
interface Drag {
  button: Button
  item: Item
  /** Where it has only taken another item for the one on the cursor. */
  swapped: Place | undefined
  /** The slots it has gone over that took something, and how many they had before. */
  cells: Array<{ at: Place, before: number }>
}

export class Pointer {
  private readonly client: Client
  private drag: Drag | undefined
  /** The button goes up in the next tick. */
  private lifting = false
  private leaving = false
  /** The item whose recipes the stonecutter shows, and in which window. */
  private stones: { window: Window, input: string | undefined } | undefined
  /** What is asked for in the next tick. */
  private readonly later: Array<() => void> = []
  /** The recipe that the recipe book has put into the grid. */
  private laid: number | undefined
  /** The ingredients that it has put there, and from which slots. */
  private lent: Array<{ from: PlayerSlot, to: Place, count: number }> = []

  constructor (client: Client) {
    this.client = client
    client.internals.pointer = { lift: () => { this.lift() }, finish: () => { this.finish() }, tellStones: (input, byServer) => { this.tellStones(input, byServer) } }
  }

  /** A slot of an open chest and the like. A barrel and a shulker box have names of their own, which only their blocks tell. */
  open (slot: number): Place {
    const { client } = this, at = client.state.screen.window?.position, block = (at && client.world.blockAt(at)?.name) ?? ''
    return { container: block === 'barrel' ? 'barrel' : block.includes('shulker_box') ? 'shulker' : 'container', slot }
  }

  /** Takes what is in a slot, puts down what is on the cursor, or swaps them; the right button takes half, or puts one down. */
  click (at: Place, button: Button = 'left'): void {
    this.press(at, button)
    this.lifting = true
  }

  /** The button goes down on a slot. With something on the cursor it can go `over` others until `release`. */
  press (at: Place, button: Button = 'left'): void {
    this.release()
    const { inventory, globals: { version } } = this.client.state, item = inventory.at(CURSOR), there = inventory.at(at)
    // the server knows the bundles by ids of their own
    if (!item && button === 'right' && isBundle(there)) { this.act('emptyBundle', { bundle: at }); return }
    if (item && there && button === 'left' && isBundle(item) !== isBundle(there)) {
      this.act('fillBundle', isBundle(there) ? { bundle: at, from: CURSOR } : { bundle: CURSOR, from: at })
      return
    }
    if (!item && !there && !isOwn(at) && this.client.state.screen.window?.type === 'crafter') { this.toggle(at.slot); return }
    if (there) this.earn(at)
    if (!item || at.container === 'furnace_output') { this.act('clickSlot', { at, button }); return }
    if (version.cursorDrag) this.client.send('serverbound_cursor_item_drag', cursorDrag('start'))
    const swapped = there && !sameItem(there, item) ? at : undefined
    this.drag = { button, item, cells: [], swapped }
    if (swapped) this.act('clickSlot', { at, button })
    else this.over(at)
  }

  /** An empty slot of a crafter is shut, or opened again. */
  private toggle (slot: number): void {
    const { client } = this, at = client.state.screen.window!.position!
    const shut = numberIn(client.world.blockEntityAt(at)?.value['disabled_slots']) ?? 0
    client.send('toggle_crafter_slot_request', toggleCrafterSlot(at, slot, !(shut >> slot & 1)))
  }

  /** The mouse goes over a slot with the button down: right puts one there, left shares the stack among all of them. */
  over (at: Place): void {
    const { drag, client: { state: { inventory } } } = this, there = inventory.at(at)
    if (!drag || (there && !sameItem(there, drag.item)) || [drag.swapped, ...drag.cells.map(cell => cell.at)].some(cell => cell && slotKey(cell) === slotKey(at))) return
    const { swapped } = drag
    if (swapped) {
      if (drag.button === 'right') return
      // the stacks change back, and the drag starts here
      drag.swapped = undefined
      this.send(() => new Draft(this.client.state).swap(swapped, CURSOR), () => draftOf('clickSlot', { at }, this.client.state))
      drag.cells.push({ at, before: there?.count ?? 0 })
      return
    }
    const { cells, button, item: { count: total } } = drag, each = Math.floor(total / (cells.length + 1))
    if (button === 'right' || !cells.length) this.act('clickSlot', { at, button })
    else {
      const moves: Array<{ from: Place, to: Place, count: number }> = []
      const extra = cells.map(({ at: from, before }) => ({ from, count: (inventory.at(from)?.count ?? 0) - before - each }))
      // the second slot makes the client take the first one's share up, and put it down again
      const [only, second] = extra
      if (only && !second) moves.push({ from: only.from, to: CURSOR, count: only.count + each }, ...(each ? [{ from: CURSOR, to: only.from, count: only.count + each }] : []))
      let need = each
      for (const { from, count } of only && !second && !each ? [] : extra) {
        const given = Math.min(count, need)
        need -= given
        moves.push({ from, to: at, count: given }, { from, to: CURSOR, count: count - given })
      }
      moves.push({ from: CURSOR, to: at, count: need })
      this.send(...moves.filter(({ count }) => count > 0).map(({ from, to, count }) => () => new Draft(this.client.state).move(from, to, count, 'place')))
    }
    cells.push({ at, before: there?.count ?? 0 })
  }

  /**
   * The second click of two: gathers the other stacks of what is on the cursor. It starts among the slots that the first click
   * was on, and goes on from the open block to the inventory and the hotbar; full stacks come last.
   */
  gather (from: Place = own(0)): void {
    const { state, state: { inventory, globals: { items } } } = this.client, held = inventory.at(CURSOR)
    if (!held) return
    const places = [...inventory.slots].flatMap(([key, item]) => {
      const [area, slot] = key.split(' '), number = Number(slot)
      if (!sameItem(item, held) || (area !== 'inventory' && area !== 'open')) return []
      return [area === 'inventory' ? own(number as PlayerSlot) : this.open(number)]
    })
    const size = items.stackSize(held.name), groups = [undefined, 'inventory', 'hotbar'], group = ({ container }: Place) => groups.indexOf(container) + (groups.includes(container) ? 0 : 1)
    const after = (at: Place) => (group(at) - group(from) + groups.length) % groups.length, full = (at: Place) => Number(inventory.at(at)!.count >= size)
    places.sort((a, b) => full(a) - full(b) || after(a) - after(b) || b.slot - a.slot)
    this.send(...places.map(from => () => {
      const draft = new Draft(state), count = Math.min(draft.need(from).count, size - draft.need(CURSOR).count)
      return count > 0 ? draft.move(from, CURSOR, count) : draft
    }))
  }

  /** The second click of two on a slot. A full stack that the first one took goes on to where the shift key sends it. */
  clickAgain (at: Place): void {
    const { inventory, globals: { items } } = this.client.state, held = inventory.at(CURSOR)
    if (!held) this.press(at)
    else if (inventory.at(at) || held.count < items.stackSize(held.name)) this.gather(at)
    else if (at.container !== 'furnace_output') {
      const { state } = this.client, makes = at.container === 'armor' || at.container === 'offhand' ? [] : this.sends(at, held)
      this.release()
      this.send(() => draftOf('clickSlot', { at }, state), ...makes)
    }
  }

  /** Clicks beside the screen: drops what is on the cursor, or one of it. */
  drop (button: Button = 'left'): void { this.throw(CURSOR, button === 'left') }

  /** The key that drops, with the mouse over a slot: one of what is on the cursor, or else one of the slot or all of it. */
  dropKey (under?: Place, all = false): void {
    if (!this.client.state.inventory.at(CURSOR)) { if (under) this.throw(under, all) } else if (!all) this.throw(CURSOR, false)
  }

  private throw (from: Place, all: boolean): void {
    const held = this.client.state.inventory.at(from)
    if (!held) return
    this.swing()
    const drops = () => { this.act('drop', { from, count: all ? held.count : 1 }) }
    // until 1.19.0 the arm swings a tick before
    if (this.client.state.globals.version.protocol < 534) this.later.push(drops)
    else drops()
  }

  /** Until 1.18.0 the client says that what comes out of a furnace gives experience. The vanilla client rolls for it, by the item: this one always says one. */
  private earn ({ container }: Place): void {
    const { state: { player, globals: { version } } } = this.client
    if (container === 'furnace_output' && version.protocol <= 475) this.client.send('spawn_experience_orb', experienceOrb(player.position))
  }

  private swing (): void { this.client.send('animate', swingArm(this.client.state.player.entityId, SwingSource.DropItem)) }

  /** The button goes up. */
  release (): void {
    if (this.drag && this.client.state.globals.version.cursorDrag) this.client.send('serverbound_cursor_item_drag', cursorDrag('stop'))
    this.drag = undefined
    this.lifting = false
  }

  /** With the shift key: the stack goes from a slot of the screen to the player's slots, and from those to the screen, or from the hotbar to the others and back. */
  shiftClick (from: Place): void {
    const item = this.client.state.inventory.at(from)
    if (!item) return
    this.earn(from)
    this.send(...this.sends(from, item))
  }

  private sends (from: Place, item: Item): Array<() => Draft> {
    const { state } = this.client, to = isOwn(from) ? this.beyond(from, item) : PLAYER.map(({ slot }): Place => ({ container: 'hotbar_and_inventory', slot }))
    return to.map(() => () => draftOf('sendTo', { from, to }, state))
  }

  private beyond (from: Place, { name }: Item): Place[] {
    const { state: { inventory, screen: { window } } } = this.client, slots = stationSlots(window?.type, name)
    if (isStore(window?.type)) return Array.from({ length: inventory.size }, (_, slot) => this.open(slot))
    return slots.length ? slots : PLAYER.filter(({ container }) => container !== own(from.slot as PlayerSlot).container)
  }

  /** A number key with the mouse over a slot. A furnace has none of it. */
  numberKey (at: Place, slot: PlayerSlot): void {
    if (!isFurnace(this.client.state.screen.window?.type)) this.act('useNumberKey', { at, hotbar: own(slot) })
  }

  /** Does one of the actions of src/actions at once, such as the button of an enchanting table or a beacon. */
  act<Name extends ActionName> (name: Name, args: ActionArgs<Name>): void { this.send(() => draftOf(name, args, this.client.state)) }

  /** Types in the name box of the anvil: `text` is all that is in it, after each key. */
  type (text: string): void {
    const { state: { screen, globals: { version } } } = this.client
    screen.typed = text
    if (version.protocol <= 486) this.client.send('filter_text_packet', filterText(text))
  }

  /** Chooses a recipe of the stonecutter, an index of `stoneRecipes`, a pattern of the loom, an offer of a villager, or a page on a lectern. */
  choose (index: number): void {
    const { client, client: { state: { screen, globals } } } = this
    screen.chosen = index
    if (screen.window?.type === 'trading') this.payFor(index)
    if (globals.version.choosesStone && screen.window?.type === 'stonecutter') client.send('serverbound_stonecutter_set_recipe', chooseStone(screen.window, index))
  }

  /** Clicks the result that a workstation shows: onto the cursor, or with the shift key to the player's slots. A number key takes it to an empty slot of the hotbar. */
  takeResult (shift = false, key?: PlayerSlot): void {
    const { state } = this.client, { screen, inventory } = state, at = key === undefined ? CURSOR : own(key), to = shift ? {} : { to: at }, repeats = state.globals.version.repeats.has('craft_recipe')
    if (key !== undefined && (inventory.at(at) || screen.window?.type === 'smithing_table')) return
    switch (screen.window?.type ?? 'inventory') {
      case 'stonecutter': {
        const recipe = stoneRecipes(state, inventory.at(STONECUTTER.input))[screen.chosen ?? -1]
        const count = shift ? inventory.at(STONECUTTER.input)?.count ?? 0 : 1, times = repeats ? Math.min(count, recipe ? this.inStack(recipe) : 1) : 1
        if (recipe) this.send(...Array.from({ length: repeats ? 1 : count }, () => () => draftOf('cutStone', { recipe: recipe.id, times, ...to }, state)))
        break
      }
      case 'loom': {
        const pattern = LOOM_PATTERNS[screen.chosen ?? -1]
        if (pattern) this.act('applyPattern', { pattern, ...to })
        break
      }
      case 'inventory': case 'workbench': {
        if (shift) this.craftAll()
        else {
          const recipe = recipeInGrid(state, this.laid)
          if (recipe && this.takes(recipe)) this.act('craftFromGrid', { recipe: recipe.id, ...to })
        }
        break
      }
      case 'trading': {
        const index = screen.chosen ?? 0, offer = offersOf(state)[index]
        if (offer && paid(state, offer)) this.act('buy', { offer: index, ...to })
        break
      }
      case 'anvil':
        if (changesNothing(new Draft(state))) break
        if (state.globals.version.protocol < 428) {
          const levels = levelsFor(new Draft(state), screen.typed !== undefined)
          if (levels) this.client.send('entity_event', payLevels(state.player.entityId, state.globals, levels))
        }
        // until 1.26.30 the client rolls for how the anvil wears: this one never does. 1.17.0 does not say it
        if (state.globals.version.protocol < 2168 && state.globals.version.protocol !== 440 && screen.window?.position) this.client.send('anvil_damage', anvilDamage(screen.window.position))
        // from 1.19.50 it goes to the player's slots with every click
        this.act('combineInAnvil', { count: materialsUsed(new Draft(state)), name: screen.typed, ...((key !== undefined || state.globals.version.protocol < 560) && to) })
        break
      case 'cartography': if (locksMap(inventory.at) || this.makes('cartography_table', CARTOGRAPHY.input, CARTOGRAPHY.additional)) this.act('drawMap', to); break
      case 'grindstone':
        if (grindsNothing(new Draft(state))) break
        // so do the enchantments that it takes off, until 1.17.40
        if (state.globals.version.protocol < 475 && inventory.at(GRINDSTONE.input)?.nbt?.value['ench']) this.client.send('spawn_experience_orb', experienceOrb(state.player.position))
        this.act('grind', to)
        break
      // before 1.18.10 the server may not list these recipes
      case 'smithing_table': if (state.globals.version.protocol < 486 || this.makes('smithing_table', SMITHING.template, SMITHING.input, SMITHING.material)) this.act('smithItem', to); break
      default: throw new ActionError('not_possible', `The screen ${screen.window?.type} has no result to take`)
    }
  }

  /** Clicks an item of the creative inventory, an entry of `globals.creative`: a stack of it, or with the right button one. What is on the cursor is thrown away. */
  takeCreative (entry: number, { button = 'left', shift = false, to = shift ? undefined : CURSOR }: { button?: Button, shift?: boolean, to?: Place | undefined } = {}): void {
    const { globals, inventory } = this.client.state, found = globals.creative.find(({ id }) => id === entry)
    if (inventory.at(CURSOR)) this.act('destroy', { from: CURSOR })
    else if (found) this.act('createItem', { entry, count: button === 'right' ? 1 : globals.items.stackSize(found.item.name), to })
  }

  /** Clicks a recipe in the recipe book. `all` makes as many as there are ingredients for, up to a stack. */
  craft (like: Recipe, { all = false }: { all?: boolean } = {}): void {
    const { state } = this.client, recipe = this.variantOf(like)
    for (let times = all ? this.inStack(recipe) : 1; times > 0; times--) if (allocate(state.inventory.own(), recipe, times)) { this.act('craftFromBook', { recipe: recipe.id, times }); return }
  }

  /** Puts the ingredients of a recipe from the recipe book into the grid; with `take` it also takes the result, as the search does: onto the cursor, or with the shift key to the player's slots. */
  select (like: Recipe, { all = false, take = false, shift = false }: { all?: boolean, take?: boolean, shift?: boolean } = {}): void {
    const { state } = this.client, recipe = this.variantOf(like), needed = cellsFor(state, recipe)
    if (!needed) return
    // what the recipe book has put into the grid before goes back to where it was, as long as all of it is there
    const lies = new Map<string, number>()
    for (const { to, count } of this.lent) lies.set(slotKey(to), (lies.get(slotKey(to)) ?? 0) + count)
    const back = this.lent.every(({ to }) => state.inventory.at(to)?.count === lies.get(slotKey(to))) ? this.lent : [], emptied = new Draft(state)
    for (const { from, to, count } of back) emptied.move(to, own(from), count)
    const stacks = back.length ? Array.from({ length: 36 }, (_, slot) => own(slot as PlayerSlot)).flatMap(place => { const item = emptied.at(place); return item ? [{ place, item }] : [] }) : state.inventory.own()
    const taking = (some: typeof needed) => ({ ...recipe, ingredients: some.map(({ ingredient }) => ingredient) })
    // of a recipe that the player can not make, what there is goes into the grid
    const cells = needed.reduce<typeof needed>((had, cell) => allocate(stacks, taking([...had, cell]), 1) ? [...had, cell] : had, []), only = taking(cells)
    const fits = (times: number) => {
      const uses = allocate(stacks, only, times)
      return uses?.every(of => of.reduce((sum, { count }) => sum + count, 0) <= Math.min(...of.map(({ item }) => state.globals.items.stackSize(item.name)))) ? uses : undefined
    }
    let times = all ? 64 : 1, uses = fits(times)
    while (!uses) uses = fits(--times)
    const moves = uses.flatMap((of, i) => of.map(({ place, count }) => ({ from: { container: 'hotbar_and_inventory' as const, slot: place.slot }, to: cells[i]!.cell, count })))
    this.send(...back.map(({ from, to, count }) => () => new Draft(state).move(to, own(from), count)),
      ...moves.map(({ from, to, count }) => () => new Draft(state).move(from, to, count)),
      ...(take && cells.length === needed.length ? [() => draftOf('craftFromGrid', { recipe: recipe.id, ...(!shift && { to: CURSOR }) }, state)] : []))
    this.laid = recipe.id
    this.lent = moves.map(({ from, to, count }) => ({ from: from.slot as PlayerSlot, to, count }))
  }

  /** Puts what the screen has lent back to the player: to the slots, or on the ground when they are full. */
  giveBack (): void {
    this.release()
    this.send(...lentTo(this.client.state.screen.window?.type).flatMap(from => this.back(from)).map(make => () => {
      const draft = make()
      if (draft.actions[0]?.type === 'drop') this.swing()
      return draft
    }))
  }

  /** Closes the screen in the next tick. What it has lent goes back first, if it has not been given back yet; the client does not wait for the answer. */
  leave ({ gives = true }: { gives?: boolean } = {}): void {
    if (gives) this.giveBack()
    this.leaving = true
  }

  /** The button of a click goes up in the tick after. */
  private lift (): void {
    for (const does of this.later.splice(0)) does()
    if (this.lifting) this.release()
  }

  /** The screen closes when the server knows what is in the hand. */
  private finish (): void {
    const { client, client: { state: { screen: { window } } } } = this
    if (this.leaving && window?.type === 'lectern') this.leaveLectern(window.position!)
    else if (this.leaving && window?.type === 'structure_editor') this.leaveStructure(window.position!)
    else if (this.leaving && window) client.send('container_close', containerClose(window))
    this.leaving = false
  }

  /** The server does not say that this screen is closed. */
  private leaveLectern (at: Vec3): void {
    const { client, client: { state: { screen } } } = this, { page, totalPages } = client.world.blockEntityAt(at)?.value ?? {}
    client.send('lectern_update', lecternPage(at, screen.chosen ?? numberIn(page) ?? 0, numberIn(totalPages) ?? 0))
    screen.window = undefined
  }

  /** Nor is this one. */
  private leaveStructure (at: Vec3): void {
    const { client, client: { state: { screen, player, globals } } } = this
    client.send('structure_block_update', structureBlock(at, client.world.blockEntityAt(at), player.uniqueId, globals.version.protocol))
    screen.window = undefined
  }

  /** Puts what is in a slot back to the player: a request for each of the slots it goes to. */
  private back (from: Place): Array<() => Draft> {
    const { state } = this.client
    return Array.from({ length: state.inventory.at(from)?.count ?? 0 }, () => () => draftOf('putBack', { from, once: true }, state))
  }

  /** What was in the slots goes back, and then the player's items for the offer go in. */
  private payFor (index: number): void {
    const { state } = this.client
    this.send(...Object.values(TRADE).flatMap(from => this.back(from)),
      ...(offersOf(state)[index]?.buy ?? []).map(({ name, place }) => () => draftOf('payIn', { name, place }, state)))
  }

  /** Of the recipes for the same item, the one that the recipe book takes: it fits the grid, and the player has what it needs. */
  private variantOf (like: Recipe): Recipe {
    const { state } = this.client, own = state.inventory.own(), made = ({ results: [item] }: Recipe) => item && `${item.name} ${kindOfItem(item)}`
    return bookChoice(state.globals, state.globals.recipes.filter(recipe => made(recipe) === made(like)),
      recipe => recipe.station === like.station && cellsFor(state, recipe) !== undefined && allocate(own, recipe, 1) !== undefined) ?? like
  }

  /** Whether a workstation shows a result for what is in its slots. */
  private makes (station: string, ...places: Place[]): boolean {
    const { state } = this.client
    return findRecipe(state, station, places.flatMap(place => state.inventory.at(place) ?? [])) !== undefined
  }

  /** Whether what a recipe makes goes onto the cursor. */
  private takes ({ results }: Recipe): boolean {
    const made = results[0]!, { inventory, globals: { items } } = this.client.state, held = inventory.at(CURSOR)
    return !held || (sameItem(held, made) && held.count + made.count <= items.stackSize(made.name))
  }

  /** How often a recipe fills one stack. */
  private inStack ({ results: [made] }: Recipe): number {
    return made ? Math.max(1, Math.floor(this.client.state.globals.items.stackSize(made.name) / made.count)) : 1
  }

  /** Makes what the grid makes until something in it is used up: a stack with each request. */
  private craftAll (): void {
    const { state, state: { globals: { recipes } } } = this.client
    let more = false
    const make = (): Draft => {
      const recipe = recipeInGrid(state, this.laid), counts = cellsOf(state.screen.window?.type).flatMap(cell => state.inventory.at(cell)?.count ?? [])
      const times = recipe && state.globals.version.repeats.has('craft_recipe') ? Math.min(...counts, this.inStack(recipe)) : 1
      if (!recipe || !this.fits(recipe, times)) return new Draft(state)
      const other = more && goesOn(recipe, state.globals.version.protocol) ? recipes.find(({ name }) => name === FOR_MORE[recipe.results[0]!.name]) : undefined
      more = true
      return draftOf('craftFromGrid', { recipe: other?.id ?? recipe.id, like: other && recipe.id, times }, state)
    }
    this.send(...Array.from({ length: 64 }, () => make))
  }

  /** Whether the player's slots have room for what a recipe makes. */
  private fits ({ results }: Recipe, times: number): boolean {
    const made = results[0]!, { inventory, globals: { items } } = this.client.state
    const size = items.stackSize(made.name), room = PLAYER.map(at => inventory.at(at)).reduce((sum, there) => sum + (!there ? size : sameItem(there, made) ? size - there.count : 0), 0)
    return room >= made.count * times
  }

  /** The client makes the locked copy as soon as the table shows it. */
  private lockMap (next: Draft | undefined): void {
    const id = longIn(next?.at(CARTOGRAPHY.input)?.nbt?.value['map_uuid'])
    if (next && id !== undefined && locksMap(next.at)) this.client.send('map_create_locked_copy', lockedCopy(id, BigInt(Math.floor(Math.random() * 2 ** 32))))
  }

  /**
   * The list of the stonecutter is another one when another item is in it, also when the server has put it there or has
   * not taken over what the client did. The client says the first recipe then, for the slot and for the list; and for a screen that opens with one.
   */
  private tellStones (input: string | undefined, byServer = false): void {
    const { client, client: { state: { screen: { window }, globals: { version } } }, stones } = this
    if (!version.choosesStone || window?.type !== 'stonecutter') return
    const opens = stones?.window !== window
    this.stones = { window, input }
    if (input !== (opens ? undefined : stones?.input)) for (let i = 0; i < (opens && byServer ? 3 : 2); i++) client.send('serverbound_stonecutter_set_recipe', chooseStone(window, 0))
  }

  private send (...makes: Array<() => Draft>): void {
    const { client, client: { state: { screen, inventory, } } } = this, before = inventory.at(STONECUTTER.input)?.name
    // what is in the stonecutter decides on its list: the client says the first recipe for the slot, and for the list
    const changes = screen.window?.type === 'stonecutter' ? makes[0]?.().changes : undefined
    if (screen.window && changes?.has(INPUT) && changes.get(INPUT)?.name !== before) {
      screen.chosen = undefined
      this.tellStones(changes.get(INPUT)?.name)
    }
    if (screen.window?.type === 'cartography' && !locksMap(inventory.at)) this.lockMap(makes[0]?.())
    client.stacks.predict(...makes)
  }
}
