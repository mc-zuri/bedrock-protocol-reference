// The open screen: what the page shows of it, and what the mouse does there.
import { changesNothing } from '../../src/actions/anvil.ts'
import { grindsNothing } from '../../src/actions/grindstone.ts'
import { LOOM_PATTERNS } from '../../src/actions/loom.ts'
import { ANVIL, BEACON, BREWING, CARTOGRAPHY, cellsOf, ENCHANTING, FURNACE, furnaceInput, GRINDSTONE, isFurnace, isStore, LOOM, SMITHING, STONECUTTER, TRADE } from '../../src/actions/slots.ts'
import { offersOf, paid } from '../../src/actions/trading.ts'
import { BrewingProperty, FurnaceProperty, OFFHAND, own, type BeaconPrimaryEffect, type BeaconSecondaryEffect, type Client, type EnchantOffer, type Item, type Place, type PlayerSlot } from '../../src/index.ts'
import { Draft, type Window } from '../../src/state/index.ts'
import { crafterAt } from '../../src/state/crafter.ts'
import { recipeInGrid } from '../../src/state/grid.ts'
import { lecternAt } from '../../src/state/lectern.ts'
import { stoneRecipes } from '../../src/state/recipes.ts'
import type { Choice, ScreenView, Slot, SlotClick } from '../shared/messages.ts'
import { itemView, title, type IconOf } from './items.ts'

interface Group { label: string, columns: number, places: Place[] }
const TITLES: Partial<Record<Window['type'], string>> = { workbench: 'Crafting Table', enchantment: 'Enchanting Table', cartography: 'Cartography Table' }
/** What a stand needs for its potions, in ticks. */
const BREWS = 400

const slots = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => own(from + i as PlayerSlot))
const one = (label: string, ...places: Place[]): Group => ({ label, columns: Math.min(3, places.length), places })

/** The slots of a screen, without those that every one has. */
function groupsOf (client: Client, { type, equips }: Window): Group[] {
  const grid = (columns: number) => ({ label: 'Grid', columns, places: cellsOf(type) })
  if (isFurnace(type)) return [one('Input', furnaceInput(type)), one('Fuel', FURNACE.fuel), one('Output', FURNACE.output)]
  if (equips) {
    const worn = equips.map((what, slot) => one(what === 'saddle' ? 'Saddle' : 'Armor', client.pointer.open(slot)))
    const chest = Array.from({ length: client.state.inventory.size }, (_, slot) => client.pointer.open(slot)).slice(equips.length)
    return [...worn, ...chest.length ? [{ label: 'Chest', columns: 5, places: chest }] : []]
  }
  if (type === 'crafter') return [grid(3)]
  if (isStore(type)) {
    const { size } = client.state.inventory
    return [{ label: 'Contents', columns: size === 9 ? 3 : size === 5 ? 5 : 9, places: Array.from({ length: size }, (_, slot) => client.pointer.open(slot)) }]
  }
  switch (type) {
    case 'inventory': return [{ label: 'Armor', columns: 1, places: [0, 1, 2, 3].map(slot => ({ container: 'armor', slot })) }, one('Off hand', OFFHAND), grid(2)]
    case 'workbench': return [grid(3)]
    case 'anvil': return [one('Item', ANVIL.input), one('Material', ANVIL.material)]
    case 'beacon': return [one('Payment', BEACON.payment)]
    case 'brewing_stand': return [one('Fuel', BREWING.fuel), one('Ingredient', BREWING.ingredient), one('Bottles', ...BREWING.bottles)]
    case 'cartography': return [one('Map', CARTOGRAPHY.input), one('Paper, compass or glass', CARTOGRAPHY.additional)]
    case 'enchantment': return [one('Item', ENCHANTING.input), one('Lapis lazuli', ENCHANTING.lapis)]
    case 'grindstone': return [one('Item', GRINDSTONE.input), one('Another one', GRINDSTONE.additional)]
    case 'loom': return [one('Banner', LOOM.input), one('Dye', LOOM.dye), one('Pattern', LOOM.material)]
    case 'smithing_table': return [one('Template', SMITHING.template), one('Item', SMITHING.input), one('Material', SMITHING.material)]
    case 'stonecutter': return [one('Stone', STONECUTTER.input)]
    case 'trading': return [one('Price', TRADE.first, TRADE.second)]
    default: return []
  }
}

export class Desk {
  private readonly client: Client
  private readonly icons: IconOf
  /** What the page has been shown: the window, and the place of each number. */
  private shown: { window: Window, places: Place[] } | undefined

  constructor (client: Client, icons: IconOf) {
    this.client = client
    this.icons = icons
  }

  view (): ScreenView | null {
    const { client, client: { state, state: { screen, screen: { window } } } } = this
    if (!window) {
      this.shown = undefined
      return null
    }
    const { shut } = crafterAt(state.world, window.type === 'crafter' ? window.position : undefined), book = window.type === 'lectern' ? lecternAt(state.world, window.position) : undefined
    const places: Place[] = [], item = (place: Place) => itemView(client, this.icons, client.inventory.at(place)), result = this.result(window)
    const groups = [...groupsOf(client, window), { label: 'Inventory', columns: 9, places: slots(9, 36) }, { label: 'Hotbar', columns: 9, places: slots(0, 9) }]
      .map(({ label, columns, places: all }) => ({ label, columns, slots: all.map(place => ({ id: places.push(place) - 1, item: item(place), ...(place.container === 'container' && shut.includes(place.slot) && { shut: true }) })) }))
    this.shown = { window, places }
    return {
      type: window.type,
      title: this.title(window),
      groups,
      cursor: item({ container: 'cursor', slot: 0 }),
      ...(result && { result }),
      choices: this.choices(window),
      ...(book && { book: { title: book.book.title ?? 'Book', author: book.book.author ?? '', pages: book.book.pages, page: book.opening * 2 + 1 } }),
      ...(window.type === 'beacon' && { beacon: true }),
      ...(window.type === 'inventory' && state.player.gameMode === 'creative' && { creative: true }),
      ...(window.type === 'anvil' && { name: screen.typed ?? '' }),
      progress: this.progress(window)
    }
  }

  /** A chest and a donkey have the name of what was opened. */
  private title ({ type, position, entityId }: Window): string {
    const { world, entities } = this.client
    const opened = entityId === undefined ? isStore(type) && position && world.blockAt(position)?.name : entities.get(entityId)?.type
    return TITLES[type] ?? title(opened && opened !== 'air' ? opened : type)
  }

  click (id: number, click: SlotClick): void {
    const { pointer } = this.client, at = this.shown?.window === this.client.state.screen.window ? this.shown?.places[id] : undefined
    // the page has yet to hear that this screen is closed
    if (!at) return
    if (typeof click === 'number') { if (Number.isInteger(click) && click >= 0 && click < 9) pointer.numberKey(at, click as PlayerSlot) }
    else if (click === 'shift') pointer.shiftClick(at)
    else if (click === 'drop') pointer.dropKey(at)
    else if (click === 'double') {
      pointer.clickAgain(at)
      pointer.release()
    } else pointer.click(at, click)
  }

  choose (index: number): void {
    const { pointer, state: { screen: { window } } } = this.client
    // two pages, which only an open book has
    if (window?.type === 'lectern' && !(index >= 0 && index * 2 < (lecternAt(this.client.state.world, window.position)?.count ?? 0))) return
    if (window?.type === 'enchantment') pointer.act('enchantItem', { offer: index as EnchantOffer })
    else if (window) pointer.choose(index)
  }

  confirmBeacon (primary: number, secondary: number): void {
    this.client.pointer.act('payBeacon', { primary: primary as BeaconPrimaryEffect, secondary: secondary as BeaconSecondaryEffect })
  }

  private like (item: Partial<Item> & Pick<Item, 'name' | 'count'> | undefined): Slot { return itemView(this.client, this.icons, item && { metadata: 0, stackId: 0, ...item }) }

  private result ({ type }: Window): ScreenView['result'] {
    const { state, state: { screen, inventory: { at } } } = this.client
    switch (type) {
      case 'inventory': case 'workbench': {
        const recipe = recipeInGrid(state)
        return { ready: !!recipe, item: this.like(recipe?.results[0]) }
      }
      case 'crafter': return { ready: false, item: this.like(recipeInGrid(state)?.results[0]), note: 'Made with each redstone pulse' }
      case 'stonecutter': {
        const recipe = stoneRecipes(state, at(STONECUTTER.input))[screen.chosen ?? -1]
        return { ready: !!recipe, item: this.like(recipe?.results[0]) }
      }
      case 'trading': {
        const offer = offersOf(state)[screen.chosen ?? 0]
        return { ready: !!offer && paid(state, offer), item: this.like(offer?.sell) }
      }
      case 'loom': return { ready: !!at(LOOM.input) && !!at(LOOM.dye) && LOOM_PATTERNS[screen.chosen ?? -1] !== undefined, item: null }
      case 'anvil': return { ready: !!at(ANVIL.input) && !changesNothing(new Draft(state)), item: null }
      case 'grindstone': return { ready: (!!at(GRINDSTONE.input) || !!at(GRINDSTONE.additional)) && !grindsNothing(new Draft(state)), item: null }
      case 'cartography': return { ready: !!at(CARTOGRAPHY.input), item: null }
      case 'smithing_table': return { ready: !!at(SMITHING.input) && !!at(SMITHING.material), item: null }
      default: return undefined
    }
  }

  private choices ({ type }: Window): Choice[] {
    const { state, state: { screen, screen: { chosen }, inventory: { at } } } = this.client
    const named = (item: Parameters<Desk['like']>[0]) => { const view = this.like(item)!; return { label: view.count > 1 ? `${view.count} ${view.label}` : view.label, icon: view.icon } }
    switch (type) {
      case 'enchantment': return at(ENCHANTING.input) ? screen.enchantOptions.map(({ cost }, i) => ({ label: `Offer ${i + 1}: needs level ${cost}, takes ${i + 1} and as much lapis lazuli` })) : []
      case 'stonecutter': return stoneRecipes(state, at(STONECUTTER.input)).map(({ results: [result] }, i) => ({ ...named(result), chosen: i === chosen }))
      case 'loom': return LOOM_PATTERNS.map((label, i) => ({ label, chosen: i === chosen }))
      case 'trading': return offersOf(state).map(({ sell, buy }, i) => ({ ...named(sell), cost: buy.map(({ name, count }) => named({ name, count })), chosen: i === (chosen ?? 0) }))
      default: return []
    }
  }

  private progress ({ type, data }: Window): ScreenView['progress'] {
    const share = (value = 0, of = 0) => of ? Math.max(0, Math.min(1, value / of)) : 0
    if (isFurnace(type)) return [{ label: 'Fire', value: share(data[FurnaceProperty.LitTime], data[FurnaceProperty.LitDuration]) }, { label: 'Done', value: share(data[FurnaceProperty.TickCount], type === 'furnace' ? 200 : 100) }]
    const left = data[BrewingProperty.BrewTime]
    return type === 'brewing_stand' ? [{ label: 'Fuel', value: share(data[BrewingProperty.FuelAmount], 20) }, { label: 'Done', value: left ? 1 - share(left, BREWS) : 0 }] : []
  }
}
