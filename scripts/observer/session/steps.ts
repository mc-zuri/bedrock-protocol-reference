// The steps that the observer's user takes on a screen, such as "left click hotbar_items[0]", played with our Pointer.
import type { Client } from '../../../src/client/client.ts'
import { ANVIL, BEACON, BREWING, CARTOGRAPHY, cellAt, ENCHANTING, FURNACE, furnaceInput, gridOf, GRINDSTONE, LOOM, SMITHING, STONECUTTER, TRADE } from '../../../src/actions/slots.ts'
import type { BeaconPrimaryEffect, EnchantOffer, PlayerSlot } from '../../../src/protocol/enums.ts'
import { offersOf } from '../../../src/actions/trading.ts'
import { allocate } from '../../../src/actions/craft.ts'
import { recipesFor } from '../../../src/state/craft-plan.ts'
import { customName } from '../../../src/actions/result.ts'
import { CURSOR, OFFHAND, own, type Place } from '../../../src/state/inventory.ts'
import type { Recipe } from '../../../src/state/recipes.ts'

/** What the vanilla client sends when it does a step: the first of them says when it did. */
export const OF_STEPS: ReadonlySet<string> = new Set(['item_stack_request', 'container_close', 'drag start', 'drag stop', 'serverbound_stonecutter_set_recipe', 'toggle_crafter_slot_request', 'lectern_update', 'structure_block_update', 'block_entity_data', 'book_edit'])

const SLOTS: Readonly<Record<string, Place>> = {
  anvil_input_items: ANVIL.input, anvil_material_items: ANVIL.material, beacon_payment_items: BEACON.payment,
  brewing_fuel_item: BREWING.fuel, brewing_input_item: BREWING.ingredient, cartography_input_items: CARTOGRAPHY.input, cartography_additional_items: CARTOGRAPHY.additional,
  enchanting_input_items: ENCHANTING.input, enchanting_lapis_items: ENCHANTING.lapis, furnace_fuel_items: FURNACE.fuel, furnace_output_items: FURNACE.output,
  grindstone_input_items: GRINDSTONE.input, grindstone_additional_items: GRINDSTONE.additional, loom_input_items: LOOM.input, loom_dye_items: LOOM.dye, loom_material_items: LOOM.material,
  smithing_table_input_items: SMITHING.input, smithing_table_material_items: SMITHING.material, smithing_table_template_items: SMITHING.template,
  stonecutter_input_items: STONECUTTER.input, trade2_ingredient1_item: TRADE.first, trade2_ingredient2_item: TRADE.second, offhand_items: OFFHAND
}
const RESULT = /^(crafting_output|(anvil|stonecutter|grindstone|cartography|smithing_table|loom)_result)_items$|^trade2_result_item$/

/** The slot that a control of the screen shows. */
function placeOf (client: Client, control: string, index: number): Place | undefined {
  const { state } = client, type = state.screen.window?.type
  switch (control) {
    case 'hotbar_items': return own(index as PlayerSlot)
    case 'inventory_items': return own(9 + index as PlayerSlot)
    case 'armor_items': return { container: 'armor', slot: index }
    case 'horse_equip_items': return { container: 'horse_equip', slot: index }
    case 'crafting_input_items': return cellAt(gridOf(type).first + index)
    case 'brewing_result_items': return BREWING.bottles[index]
    case 'furnace_ingredient_items': return type && furnaceInput(type)
    // the chest of a donkey comes after what it wears
    case 'container_items': return client.pointer.open(index + (client.state.screen.window?.equips?.length ?? 0))
    default: return SLOTS[control]
  }
}

/** What a step does, one after the other: each part at the packet of the vanilla client that `by` names, or at any of its packets. */
export interface Part {
  by?: string
  does: () => void
  /** The slot that it goes over: a request that puts something there has done this part too. */
  over?: () => number
}

const EFFECTS: Readonly<Record<string, BeaconPrimaryEffect>> = { speed: 1, haste: 3, strength: 5, jump: 8, resist: 11 }

/** What the observer writes about a click in the recipe book, and about its case. */
export interface CraftLog { recipe?: unknown, matched?: unknown, mode?: unknown, collection?: unknown, all?: unknown, expect?: { recipe_id?: string }, set?: unknown, sets?: unknown, type?: unknown }

/** What an older observer has called in the screen, case by case, where its steps do not say it: from the generator of those scenarios. */
const CALLS: Readonly<Record<string, readonly string[]>> = {
  clicks_take_half: ['half', 'all'],
  clicks_take_amount: ['three', 'all'],
  clicks_place_one: ['all', 'half', 'half', 'half', 'all'],
  clicks_place_onto_same: ['half', 'all', 'all', 'all'],
  clicks_shift_move: ['shift'],
  clicks_shift_move_merge: ['half', 'all', 'shift'],
  clicks_hotkey_to_hotbar: ['all', 'all', 'hover', 'key'],
  clicks_hotkey_swap: ['all', 'all', 'hover', 'key'],
  clicks_drop_all: ['drop all'],
  clicks_drop_one: ['drop one'],
  clicks_drop_cursor_all: ['all', 'throw all', 'all'],
  clicks_drop_cursor_one: ['all', 'throw one'],
  clicks_gather: ['half', 'all', 'half', 'all', 'all', 'gather', 'all']
}

/** The recordings of an observer whose keys have not reached the client while the mouse was over a slot: it has taken a click with shift for one without.
 * Its choice in the recipe book lays as much as there is. */
export const WITHOUT_KEYS = /1\.26\.51\.1-clicks_mouse|1\.26\.(20\.4|40\.5)-trace_clicks/

export class Steps {
  private readonly client: Client
  private readonly hasKeys: boolean
  private calls: string[] = []
  private hovered: Place | undefined
  /** The name box of the anvil has been clicked. */
  private named = false
  /** What the observer has said about the next click: what it types, or the slot at the point that it clicks. */
  private text: string | undefined
  private slot: Place | undefined
  private effect: BeaconPrimaryEffect | undefined
  /** What has been typed into the book that is open, until it is said. */
  private words: string | undefined
  private writes = false
  /** The slot that a drag starts at, for the older recordings: their step does not say it. */
  private first = 0
  /** What a case of an older observer is about: its steps do not say when the shift key is down. */
  private mode = ''

  constructor (client: Client, hasKeys = true) {
    this.client = client
    this.hasKeys = hasKeys
  }

  /** What the observer says about a case that starts. */
  starts ({ gesture, index, name, mode = name }: { gesture?: unknown, index?: unknown, name?: unknown, mode?: unknown }): void {
    this.first = /^D[LR]\d$/.test(String(gesture)) ? Number(index) : 0
    this.mode = String(mode)
    this.calls = [...CALLS[String(name)] ?? []]
  }

  /** What the observer has written with `log`. */
  note ({ text, collection, index }: { text?: unknown, collection?: unknown, index?: unknown }): void {
    if (typeof text === 'string') this.text = text
    if (typeof collection === 'string') this.slot = placeOf(this.client, collection, Number(index))
  }

  /** The parts of a step; none when there is nothing to do, and undefined for one that can not be played yet. */
  read (said: string): Part[] | undefined {
    const text = this.hasKeys ? said : said.replace(/^shift /, '')
    if (!this.hasKeys && /^key \S+ over /.test(text)) return []
    if (/^(wait|watch for|screenshot|dump layout|log|look yaw|command|test case|case|craft|attack|inventory|key space)\b/.test(text)) return []
    const { pointer, state } = this.client, { screen, inventory, globals } = state
    // a villager's screen opens with the last offer that the player can pay for
    if (text === 'use') return [{ by: 'item_stack_request', does: () => { if (screen.window?.type === 'trading') pointer.choose(offersOf(state).findLastIndex(({ buy }) => buy.every(({ name, count }) => inventory.count(name) >= count))) } }]
    const middle = text.startsWith('middle click at '), slot = / click at /.test(text) ? this.slot : undefined
    if (slot) this.slot = undefined
    if (middle) return []
    if (slot) return this.press(() => slot, 'left')
    // the observer clicks the second offer, and the first
    if (text === 'left click at -90,-28' && screen.window?.type === 'trading') return [{ does: () => { pointer.choose(1) } }]
    if (text === 'left click next_button' && screen.window?.type === 'lectern') return [{ by: 'lectern_update', does: () => { pointer.choose((screen.chosen ?? 0) + 1) } }]
    if (text === 'left click trade_toggle') return [{ does: () => { pointer.choose(0) } }]
    if (text === 'left click text_edit_control' && this.text !== undefined) {
      const input = inventory.at(ANVIL.input)
      if (input) screen.typed = (customName(input) ?? globals.items.displayName(input.name)) + this.text
      return []
    }
    if (text === 'close screen' || text === 'key esc' || text === 'left click close_button_image') {
      if (screen.sign) return [{ by: 'block_entity_data', does: () => { this.client.writing.sign() } }]
      if (screen.window?.type === 'lectern') return [{ by: 'lectern_update', does: () => { pointer.leave() } }]
      if (screen.window?.type === 'structure_editor') return [{ by: 'structure_block_update', does: () => { pointer.leave() } }]
      let gives = true
      return [{ by: 'item_stack_request', does: () => { pointer.giveBack(); gives = false } }, { by: 'container_close', does: () => { pointer.leave({ gives }) } }]
    }
    const typed = /^type '(.*)'$/.exec(text)?.[1]
    if (typed !== undefined && this.writes) { this.words = typed; return [] }
    const inBook = this.book(text)
    if (inBook) return inBook
    const [, dragged, cells, over = '', named] = /^(left|right) drag over (\d+) cells of ([a-z0-9_]+)(?:: ([\d,]+))?$/.exec(text) ?? []
    // the text that is typed next is not in the log
    if (/^left click at (?!230,0$)/.test(text) && this.client.state.screen.window?.type === 'anvil') { this.named = true; return [] }
    const outside = /^(left|right) click at -?\d+,-?\d+$/.exec(text)?.[1]
    if (outside && this.client.state.screen.window?.type !== 'trading') return [{ by: 'animate', does: () => { pointer.drop(outside as 'left' | 'right') } }]
    if (dragged) {
      const indices = named?.split(',').map(Number) ?? Array.from({ length: Number(cells) }, (_, i) => this.first + i)
      const parts = indices.map((index, i): Part => ({ by: 'item_stack_request', ...(i > 0 && { over: () => this.need(over, index).slot }), does: () => {
        const at = this.need(over, index)
        if (i) pointer.over(at)
        else pointer.press(at, dragged as 'left' | 'right')
      } }))
      return [...parts, { by: 'drag stop', does: () => { pointer.release() } }]
    }
    const [, shift, button = '', control = '', number, twice] = /^(shift )?(left|right) click #?([a-z0-9_]+)\[(\d+)\]( x2)?$/.exec(text) ?? [], index = Number(number)
    const [, number2, entry] = /^key (\d) over recipe_book\[(\d+)\]$/.exec(text) ?? []
    if (number2) return [{ does: () => { this.create(Number(entry), { to: own(Number(number2) - 1 as PlayerSlot) }) } }]
    const [, all, letter = '', under = '', cell] = /^key (ctrl\+)?(\d|q) over ([a-z0-9_]+)\[(\d+)\]$/.exec(text) ?? []
    if (letter) {
      const result = RESULT.test(under), slot = Number(letter) - 1 as PlayerSlot
      return [{ does: () => {
        if (letter === 'q') pointer.dropKey(result ? undefined : this.need(under, Number(cell)), all !== undefined)
        else if (result) pointer.takeResult(false, slot)
        else pointer.numberKey(this.need(under, Number(cell)), slot)
      } }]
    }
    const [, area, place] = /^ui ([a-z0-9_]+)\[(\d+)\]$/.exec(text) ?? []
    if (area) return this.direct(area, Number(place))
    if (!control) return undefined
    if (twice && RESULT.test(control)) return [{ does: () => { pointer.takeResult() } }, { by: 'item_stack_request', does: () => { pointer.takeResult() } }]
    if (twice) return [{ does: () => { pointer.click(this.need(control, index)) } }, { by: 'item_stack_request', does: () => { pointer.clickAgain(this.need(control, index)) } }]
    if (control in EFFECTS) { this.effect = EFFECTS[control]; return [] }
    return [{ does: () => {
      if (control === 'stones' || control === 'patterns') pointer.choose(index)
      else if (control === 'enchant_buttons') pointer.act('enchantItem', { offer: index as EnchantOffer })
      else if (control === 'confirm') { if (this.effect) pointer.act('payBeacon', { primary: this.effect }) } else if (RESULT.test(control)) { if (button === 'left' || shift || /^crafting/.test(control)) pointer.takeResult(shift !== undefined && this.mode !== 'mouse_book_shift_output') }
      else if (control === 'recipe_book') this.create(index, { button: button as 'left' | 'right', shift: shift !== undefined })
      else if (shift) pointer.shiftClick(this.need(control, index))
      else pointer.press(this.need(control, index), button as 'left' | 'right')
    } }, { by: 'drag stop', does: () => { pointer.release() } }]
  }

  /** An older observer has called the screen itself: one item goes into every cell of the grid, and the case says how the result is taken. */
  private direct (area: string, index: number): Part[] {
    const { pointer } = this.client, call = this.calls.shift()
    if (call) return this.call(call, this.need(area, index), index)
    return [{ does: () => {
      if (RESULT.test(area)) { if (!/hotkey|drop/.test(this.mode)) pointer.takeResult(/shift$|mixed/.test(this.mode)) }
      else if (this.mode.endsWith('hotkey') && area === 'hotbar_items' && index === 8) pointer.takeResult(false, index)
      else pointer.click(this.need(area, index), area.startsWith('crafting') ? 'right' : 'left')
    } }]
  }

  private call (call: string, at: Place, index: number): Part[] {
    const { pointer } = this.client, { hovered } = this
    if (call === 'hover') { this.hovered = at; return [] }
    return [{ does: () => {
      if (call === 'shift') pointer.shiftClick(at)
      else if (call === 'key') pointer.numberKey(hovered!, index as PlayerSlot)
      else if (call === 'three') pointer.act('move', { from: at, to: CURSOR, count: 3 })
      else if (call === 'gather') pointer.act('move', { from: at, to: CURSOR })
      else if (call.startsWith('drop')) pointer.dropKey(at, call === 'drop all')
      else if (call.startsWith('throw')) pointer.drop(call === 'throw all' ? 'left' : 'right')
      else pointer.click(at, call === 'half' ? 'right' : 'left')
    } }]
  }

  /** The name that a request of the vanilla client gives: what has been typed. */
  typed (name: string): void {
    if (this.named) this.client.state.screen.typed = name
    this.named = false
  }

  /** The title that the vanilla client signs a book with: it is not in the log. */
  titled (title: string): void { this.words = title }

  /** A click in the recipe book: the step does not say what comes of it. */
  craft ({ recipe: item, matched, mode, collection, all, expect, set, sets, type }: CraftLog): Part[] {
    const { client, client: { pointer, state } } = this, name = expect?.recipe_id?.replace('minecraft:', '')
    // without the recipe's name it is one that the player has the ingredients for
    const canMake = (one: Recipe) => Number(allocate(state.inventory.own(), one, 1) !== undefined)
    const recipe = state.globals.recipes.find(one => one.name === name) ?? [item, matched].flatMap(like => recipesFor(state.globals, String(like))).sort((a, b) => canMake(b) - canMake(a))[0]
    if (!recipe) { client.problems.push(new Error(`The server has no recipe ${name ?? String(item)}`)); return [] }
    // an older observer has not written whether its click has hit: the client's request says so
    return [{ ...(type === 'craft' && { by: 'item_stack_request' }), does: () => {
      if (mode === 'auto') pointer.craft(recipe, { all: all === true })
      else pointer.select(recipe, { all: all === true || !this.hasKeys || Number(sets) > 1 || /^mouse_book_shift|select_shift|select_button/.test(this.mode), shift: this.mode.includes('select_shift'), take: set === undefined ? collection === 'recipe_search' : set === 'book_select' })
    } }]
  }

  /** The observer writes on the first page, and turns to the next ones; its clicks in the list of the pages are at fixed points. */
  private book (text: string): Part[] | undefined {
    const { writing } = this.client, part = (does: () => void): Part[] => [{ by: 'book_edit', does }]
    if (text === 'left click page_text') { this.writes = true; return [] }
    if (!this.writes) return undefined
    switch (text) {
      case 'left click next_button': {
        const { words } = this
        this.words = undefined
        // said when the text is left, and when the page is turned
        return part(() => { if (words === undefined) writing.page(2, ''); else for (let i = 0; i < 2; i++) writing.page(0, words) })
      }
      case 'left click edit_page': case 'left click sign_button': case 'left click title_text_box': return []
      case 'left click at -84,65.5': return part(() => { writing.addPage(4) })
      case 'left click at -44.5,65.5': return part(() => { writing.swapPages(4, 5) })
      case 'left click at -66,65.5': return part(() => { writing.deletePage(4) })
      case 'left click finalize_button': { this.writes = false; return part(() => { writing.signBook(this.words ?? '') }) }
      default: return undefined
    }
  }

  private press (at: () => Place, button: 'left' | 'right'): Part[] {
    const { pointer } = this.client
    return [{ does: () => { pointer.press(at(), button) } }, { by: 'drag stop', does: () => { pointer.release() } }]
  }

  /** An item of the first page of the creative inventory. */
  private create (index: number, how: Parameters<Client['pointer']['takeCreative']>[1]): void {
    const entry = this.client.state.globals.creative[index]
    if (!entry) throw new Error(`The creative inventory has no item ${index}`)
    this.client.pointer.takeCreative(entry.id, how)
  }

  private need (control: string, index: number): Place {
    const at = placeOf(this.client, control, index)
    if (!at) throw new Error(`No slot is known for ${control}[${index}]`)
    return at
  }
}
