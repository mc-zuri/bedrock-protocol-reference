// Items and recipe ingredients, the same on every version, and their forms in packets.
import type { VersionInfo } from './version.ts'

export interface Item {
  /** Without the namespace when it is minecraft's: "oak_planks". */
  name: string
  count: number
  metadata: number
  /** The server's id of this stack; 0 when it has none. */
  stackId: number
  /** The item's NBT as prismarine-nbt has it. */
  nbt?: any
  blockId?: number
  canPlaceOn?: string[]
  canDestroy?: string[]
  /** Only a shield has one. */
  blockingTick?: unknown
}

export type ItemLike = Pick<Item, 'name' | 'count'> & Partial<Item>

export type Ingredient =
  | { type: 'item', name: string, /** undefined: any */ metadata?: number, count: number }
  | { type: 'tag', tag: string, count: number }
  | { type: 'molang', expression: string, version: number, count: number }
  | { type: 'alias', name: string, count: number }
  | { type: 'empty', count: number }

/** Any metadata, on the wire. */
const ANY = 32767

export const shortName = (name: string) => name.replace(/^minecraft:/, '')
export const fullName = (name: string) => name.includes(':') ? name : `minecraft:${name}`

/** Turns the version's item packets into items and back. The server sends the network ids when a player joins. */
export class ItemCodec {
  readonly version: VersionInfo
  private readonly names = new Map<number, string>()
  private readonly ids = new Map<string, number>()

  constructor (version: VersionInfo) {
    this.version = version
  }

  /** The itemstates of start_game or item_registry. */
  register (itemstates: Array<{ name: string, runtime_id: number }>): void {
    for (const { name, runtime_id: id } of itemstates) {
      this.names.set(id, shortName(name))
      this.ids.set(shortName(name), id)
    }
  }

  networkId (name: string): number {
    const id = this.ids.get(shortName(name))
    if (id === undefined) throw new Error(`The server has no item "${name}"`)
    return id
  }

  has (name: string): boolean {
    return this.ids.has(shortName(name))
  }

  stackSize (name: string): number {
    return this.version.items[shortName(name)]?.stackSize ?? 64
  }

  /** How much damage breaks the item. */
  durability (name: string): number | undefined {
    return this.version.items[shortName(name)]?.maxDurability
  }

  private nameOf (id: number): string {
    return this.names.get(id) ?? `unknown:${id}`
  }

  /** An item of any packet: Item, ItemLegacy, ItemV4, ItemStack or a request's descriptor. Undefined is an empty slot. */
  read (raw: any): Item | undefined {
    if (raw?.item) return this.read({ ...raw.item, stack_id: raw.runtime_id ?? raw.stack_id }) // 1.16.201-210 keep the stack id outside
    const named = raw?.type === 'name'
    if (!raw || (!named && !raw.network_id)) return undefined
    const extra = raw.extra ?? raw
    const item: Item = {
      name: named ? shortName(raw.name) : this.nameOf(raw.network_id),
      count: raw.count ?? raw.auxiliary_value & 0xff,
      metadata: raw.metadata ?? raw.auxiliary_value >> 8,
      stackId: (typeof raw.stack_id === 'object' ? raw.stack_id.id : raw.stack_id) ?? 0
    }
    if (hasNbt(extra)) item.nbt = extra.nbt.nbt
    if (raw.block_runtime_id) item.blockId = raw.block_runtime_id
    if (extra.can_place_on?.length) item.canPlaceOn = extra.can_place_on
    if (extra.can_destroy?.length) item.canDestroy = extra.can_destroy
    const tick = extra.blocking_tick ?? raw.blocking_tick
    if (tick !== undefined) item.blockingTick = tick
    return item
  }

  /** The form of inventory and equipment packets. */
  write (item: ItemLike | undefined): any {
    if (!item) return { network_id: 0, count: 0, metadata: 0, has_stack_id: this.version.stackIdVariant || this.version.resultForm === 'descriptor' ? false : 0, block_runtime_id: 0, extra: this.extra({ name: 'air', count: 0 }) }
    const stackId = item.stackId ?? 0
    const plain = this.writePlain(item)
    if (this.version.resultForm === 'auxiliary') return plain
    // from 1.26.20 this is a boolean, before it a number; both are written the same
    return { ...plain, has_stack_id: stackId !== 0, stack_id: this.version.stackIdVariant ? { type: 'item_stack_net_id', id: stackId } : stackId }
  }

  /** The form of a request's results. */
  writeResult (item: ItemLike): any {
    if (this.version.resultForm !== 'descriptor') return this.writePlain(item)
    return { type: 'name', legacy_type: 1, name: fullName(item.name), metadata: item.metadata ?? 0, count: item.count, block_runtime_id: item.blockId ?? 0, extra: this.extra(item) }
  }

  private writePlain (item: ItemLike): any {
    const base = { network_id: this.networkId(item.name) }
    const extra = this.extra(item)
    if (this.version.resultForm === 'auxiliary') return { ...base, auxiliary_value: (item.metadata ?? 0) << 8 | item.count, ...extra }
    return { ...base, count: item.count, metadata: item.metadata ?? 0, block_runtime_id: item.blockId ?? 0, extra }
  }

  private extra (item: ItemLike): any {
    return {
      has_nbt: item.nbt !== undefined,
      nbt: item.nbt && { version: 1, nbt: item.nbt },
      can_place_on: item.canPlaceOn ?? [],
      can_destroy: item.canDestroy ?? [],
      blocking_tick: item.blockingTick ?? 0n
    }
  }

  readIngredient (raw: any): Ingredient {
    const count = raw.count ?? 0
    const metadata = (value: number) => value === ANY ? undefined : value
    const type = raw.descriptor_type ?? raw.type
    if (type === undefined) return raw.network_id ? { type: 'item', name: this.nameOf(raw.network_id), metadata: metadata(raw.network_data), count } : { type: 'empty', count }
    if (type === 'int_id_meta') return raw.network_id ? { type: 'item', name: this.nameOf(raw.network_id), metadata: metadata(raw.metadata), count } : { type: 'empty', count }
    if (type === 'string_id_meta' || type === 'name') return { type: 'item', name: shortName(raw.name), metadata: metadata(raw.metadata), count }
    if (type === 'item_tag') return { type: 'tag', tag: raw.tag, count }
    if (type === 'molang') return { type: 'molang', expression: raw.expression, version: raw.version, count }
    if (type === 'complex_alias') return { type: 'alias', name: shortName(raw.name), count }
    return { type: 'empty', count }
  }

  /** The form of a craft_recipe_auto action. */
  writeIngredient (ingredient: Ingredient): any {
    const { count } = ingredient
    const names = this.version.ingredientForm === 'name'
    switch (ingredient.type) {
      case 'item': {
        const metadata = ingredient.metadata ?? ANY
        return names
          ? { type: 'name', legacy_type: 1, name: fullName(ingredient.name), metadata, count }
          : { type: 'int_id_meta', network_id: this.networkId(ingredient.name), metadata, count }
      }
      case 'molang': return { type: 'molang', legacy_type: 2, expression: ingredient.expression, version: ingredient.version, count }
      case 'tag': return { type: 'item_tag', legacy_type: 3, tag: ingredient.tag, count }
      case 'alias': return { type: 'complex_alias', name: fullName(ingredient.name), count }
      case 'empty': return names ? { type: 'invalid', legacy_type: 0, count } : { type: 'int_id_meta', network_id: 0, count }
    }
  }
}

const hasNbt = (extra: any) => (extra.has_nbt === true || extra.has_nbt === 'true') && extra.nbt
