// The steps that the observer's user takes on a screen, such as "left click hotbar_items[0]", played with our Pointer.
import type { Client } from '../../../src/client/client.ts'
import { ANVIL, BEACON, BREWING, CARTOGRAPHY, cellAt, ENCHANTING, FURNACE, furnaceInput, gridOf, GRINDSTONE, LOOM, SMITHING, STONECUTTER } from '../../../src/actions/slots.ts'
import type { BeaconPrimaryEffect, EnchantOffer, PlayerSlot } from '../../../src/protocol/enums.ts'
import { recipesFor } from '../../../src/screens/crafting.ts'
import { OFFHAND, own, type Place } from '../../../src/state/inventory.ts'

/** What the vanilla client sends when it does a step: the first of them says when it did. */
export const OF_STEPS: ReadonlySet<string> = new Set(['item_stack_request', 'container_close', 'drag start', 'drag stop', 'serverbound_stonecutter_set_recipe'])

const SLOTS: Readonly<Record<string, Place>> = {
  anvil_input_items: ANVIL.input, anvil_material_items: ANVIL.material, beacon_payment_items: BEACON.payment,
  brewing_fuel_item: BREWING.fuel, brewing_input_item: BREWING.ingredient, cartography_input_items: CARTOGRAPHY.input, cartography_additional_items: CARTOGRAPHY.additional,
  enchanting_input_items: ENCHANTING.input, enchanting_lapis_items: ENCHANTING.lapis, furnace_fuel_items: FURNACE.fuel, furnace_output_items: FURNACE.output,
  grindstone_input_items: GRINDSTONE.input, grindstone_additional_items: GRINDSTONE.additional, loom_input_items: LOOM.input, loom_dye_items: LOOM.dye, loom_material_items: LOOM.material,
  smithing_table_input_items: SMITHING.input, smithing_table_material_items: SMITHING.material, smithing_table_template_items: SMITHING.template,
  stonecutter_input_items: STONECUTTER.input, offhand_items: OFFHAND
}
const RESULT = /^(crafting_output|(anvil|stonecutter|grindstone|cartography|smithing_table|loom)_result)_items$/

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
    case 'container_items': return client.pointer.open(index)
    default: return SLOTS[control]
  }
}

/** What a step does, one after the other: each part at the packet of the vanilla client that `by` names, or at any of its packets. */
export interface Part { by?: string, does: () => void }

const EFFECTS: Readonly<Record<string, BeaconPrimaryEffect>> = { speed: 1, haste: 3, strength: 5, jump: 8, resist: 11 }

/** What the observer writes about a click in the recipe book, and about its case. */
export interface CraftLog { recipe?: unknown, mode?: unknown, collection?: unknown, all?: unknown, expect?: { recipe_id?: string }, set?: unknown, sets?: unknown }

export class Steps {
  private readonly client: Client
  /** The name box of the anvil has been clicked. */
  private named = false
  private effect: BeaconPrimaryEffect | undefined

  constructor (client: Client) { this.client = client }

  /** The parts of a step; none when there is nothing to do, and undefined for one that can not be played yet. */
  read (text: string): Part[] | undefined {
    if (/^(wait|watch for|screenshot|dump layout|log|look yaw|command|test case|case|craft|use|attack|inventory|key space)\b/.test(text)) return []
    const { pointer } = this.client
    if (text === 'close screen' || text === 'key esc') return [{ by: 'item_stack_request', does: () => { pointer.giveBack() } }, { by: 'container_close', does: () => { pointer.leave() } }]
    const [, dragged, cells, over = ''] = /^(left|right) drag over (\d+) cells of ([a-z0-9_]+)$/.exec(text) ?? []
    // the text that is typed next is not in the log
    if (/^left click at /.test(text) && this.client.state.screen.window?.type === 'anvil') { this.named = true; return [] }
    const outside = /^(left|right) click at -?\d+,-?\d+$/.exec(text)?.[1]
    if (outside && this.client.state.screen.window?.type !== 'trading') return [{ does: () => { pointer.drop(outside as 'left' | 'right') } }]
    if (dragged) {
      const parts = Array.from({ length: Number(cells) }, (_, i): Part => ({ by: 'item_stack_request', does: () => {
        const at = this.need(over, i)
        if (i) pointer.over(at)
        else pointer.press(at, dragged as 'left' | 'right')
      } }))
      return [...parts, { by: 'drag stop', does: () => { pointer.release() } }]
    }
    const [, shift, button = '', control = '', number, twice] = /^(shift )?(left|right) click #?([a-z0-9_]+)\[(\d+)\]( x2)?$/.exec(text) ?? [], index = Number(number)
    if (!control) return undefined
    if (twice) return [{ does: () => { pointer.click(this.need(control, index)) } }, { by: 'item_stack_request', does: () => { pointer.gather() } }]
    if (control in EFFECTS) { this.effect = EFFECTS[control]; return [] }
    return [{ does: () => {
      if (control === 'stones' || control === 'patterns') pointer.choose(index)
      else if (control === 'enchant_buttons') pointer.act('enchantItem', { offer: index as EnchantOffer })
      else if (control === 'confirm') { if (this.effect) pointer.act('payBeacon', { primary: this.effect }) } else if (RESULT.test(control)) pointer.takeResult(shift !== undefined)
      else if (shift) pointer.shiftClick(this.need(control, index))
      else pointer.press(this.need(control, index), button as 'left' | 'right')
    } }, { by: 'drag stop', does: () => { pointer.release() } }]
  }

  /** The name that a request of the vanilla client gives: what has been typed. */
  typed (name: string): void {
    if (this.named) this.client.state.screen.typed = name
    this.named = false
  }

  /** A click in the recipe book: the step does not say what comes of it. */
  craft ({ recipe: item, mode, collection, all, expect, set, sets }: CraftLog): Part[] {
    const { client, client: { pointer, state } } = this, name = expect?.recipe_id?.replace('minecraft:', '')
    const recipe = state.globals.recipes.find(one => one.name === name) ?? recipesFor(state, String(item))[0]
    if (!recipe) { client.problems.push(new Error(`The server has no recipe ${name}`)); return [] }
    return [{ does: () => {
      if (mode === 'auto') pointer.craft(recipe, { all: all === true })
      else pointer.select(recipe, { all: all === true || Number(sets) > 1, take: set === undefined ? collection === 'recipe_search' : set === 'book_select' })
    } }]
  }

  private need (control: string, index: number): Place {
    const at = placeOf(this.client, control, index)
    if (!at) throw new Error(`No slot is known for ${control}[${index}]`)
    return at
  }
}
