// Items and recipe ingredients, the same on every version, and their forms in packets.
import prismarineRegistry, { type ItemState, type Registry } from 'prismarine-registry'
import type { MCProtocol, Merged, NBT } from './packets.ts'
import type { VersionInfo } from './version-info.ts'

type AnyItem = MCProtocol.Bedrock.Read.Types.Item | MCProtocol.Bedrock.Read.Types.ItemV4 | MCProtocol.Bedrock.Read.Types.ItemLegacy | MCProtocol.Bedrock.Read.Types.ItemStackRequestInstanceDescriptor
/** An item of any packet, except for the pair of stack id and item in 1.16. */
type RawItem = Merged<AnyItem>
export type PacketItem = AnyItem | MCProtocol.Bedrock.Read.Types.ItemStack
type PacketIngredient = Merged<MCProtocol.Bedrock.Read.Types.RecipeIngredient | MCProtocol.Bedrock.Read.Types.RecipeIngredient2>

type ItemOut = MCProtocol.Bedrock.Write.Types.Item
type ItemV4Out = MCProtocol.Bedrock.Write.Types.ItemV4
type DescriptorOut = MCProtocol.Bedrock.Write.Types.ItemStackRequestInstanceDescriptor
type IngredientOut = MCProtocol.Bedrock.Write.Types.RecipeIngredient
type NamedIngredientOut = MCProtocol.Bedrock.Write.Types.RecipeIngredient2

export interface Item {
  /** Without the namespace when it is minecraft's: "oak_planks". */
  name: string
  count: number
  metadata: number
  /** The server's id of this stack; 0 when it has none, negative when a request made it that is not answered yet. */
  stackId: number
  nbt?: NBT
  blockId?: number
  /** The kind of a block that the server tells by its block id only: planks are acacia when it is 4. */
  variant?: number
  canPlaceOn?: string[]
  canDestroy?: string[]
  /** Only a shield has one. */
  blockingTick?: MCProtocol.Bedrock.Int64Write
  /** The last request that has changed the stack. */
  request?: number
}

/** Which of the items of one name it is. */
export const kindOfItem = ({ metadata = 0, variant = metadata }: Pick<ItemLike, 'metadata' | 'variant'>): number => variant

/** Whether they have the same name, and are the same of the items with that name. */
export const isSameKind = (a: Pick<ItemLike, 'name' | 'metadata' | 'variant'>, b: Pick<ItemLike, 'name' | 'metadata' | 'variant'>): boolean => a.name === b.name && kindOfItem(a) === kindOfItem(b)

export type ItemLike = Pick<Item, 'name' | 'count'> & Partial<Item>

export type Ingredient =
  | { type: 'item', name: string, /** undefined: any */ metadata?: number | undefined, count: number }
  | { type: 'tag', tag: string, count: number }
  | { type: 'molang', expression: string, version: number, count: number }
  | { type: 'alias', name: string, count: number }
  | { type: 'empty', count: number }

/** Any metadata, on the wire. */
const ANY = 32767

export const shortName = (name: string): string => name.replace(/^minecraft:/, '')
export const fullName = (name: string): string => name.includes(':') ? name : `minecraft:${name}`

/** What the form of a packet depends on: the version, and the items that the server has named. */
export interface Context { version: VersionInfo, items: ItemCodec }

/** Turns the version's item packets into items and back. The server sends the network ids when a player joins. */
export class ItemCodec {
  readonly version: VersionInfo
  readonly registry: Registry
  private known = false

  constructor (version: VersionInfo, registry = prismarineRegistry(`bedrock_${version.version}`)) {
    this.version = version
    this.registry = registry
  }

  /** From start_game: the ids of the blocks, and until 1.21.60 of the items. */
  start (packet: Parameters<Registry['handleStartGame']>[0]): void {
    this.registry.handleStartGame(packet)
    if (packet.itemstates?.length) this.known = true
  }

  /** The ids of the items: from 1.21.60 in item_registry. */
  register (itemstates: readonly ItemState[]): void {
    this.registry.handleItemRegistry({ itemstates })
    this.known = true
  }

  private find (name: string) { return this.registry.itemsByName[shortName(name)] }

  networkId (name: string): number {
    const id = this.known ? this.find(name)?.id : undefined
    if (id === undefined) throw new Error(`The server has no item "${name}"`)
    return id
  }

  has (name: string): boolean { return this.known && this.find(name) !== undefined }

  stackSize (name: string): number { return this.find(name)?.stackSize ?? 64 }

  /** How much damage breaks the item. */
  durability (name: string): number | undefined { return this.find(name)?.maxDurability }

  displayName (name: string): string { return this.find(name)?.displayName ?? name }

  private nameOf (id: number): string { return this.registry.items[id]?.name ?? `unknown:${id}` }

  /** Which of its block's states an item is, from the block's runtime id; 0 for the first, and when it is not known. */
  private variantOf (name: string, blockId: number): number { return Math.max(0, this.registry.blocksByName[name]?.states?.indexOf(blockId) ?? 0) }

  /** The runtime id of an item's block, where the packets do not say it: until 1.16.210. */
  private blockOf (name: string, metadata: number): number | undefined {
    const block = this.registry.blocksByName[name]
    return block?.states?.[metadata] ?? block?.defaultState
  }

  /** An item of any packet. Undefined is an empty slot. */
  read (packet: PacketItem | undefined): Item | undefined {
    if (!packet) return undefined
    if ('item' in packet) { // 1.16.201 and 1.16.210 keep the stack id outside
      const item = this.read(packet.item)
      return item && { ...item, stackId: packet.runtime_id ?? packet.stack_id ?? 0 }
    }
    const raw: RawItem = packet
    if (raw.type === 'molang' || raw.type === 'item_tag') throw new Error(`An item cannot be a ${raw.type}`)
    const name = raw.type === 'name' ? shortName(raw.name ?? '') : raw.network_id ? this.nameOf(raw.network_id) : undefined
    if (name === undefined) return undefined
    const { auxiliary_value: auxiliary = 0, stack_id: stackId = 0, block_runtime_id: told } = raw
    const metadata = raw.metadata ?? auxiliary >> 8
    const variant = metadata === 0 && told ? this.variantOf(name, told) : 0
    const blockId = 'auxiliary_value' in raw ? this.blockOf(name, metadata) : told
    const extra: Merged<NonNullable<RawItem['extra']> | RawItem> = raw.extra ?? raw
    return {
      name,
      count: raw.count ?? auxiliary & 0xff,
      metadata,
      stackId: typeof stackId === 'object' ? stackId.id : stackId,
      ...(extra.nbt && { nbt: extra.nbt.nbt }),
      ...(blockId && { blockId }),
      ...(variant && { variant }),
      ...(extra.can_place_on?.length && { canPlaceOn: extra.can_place_on }),
      ...(extra.can_destroy?.length && { canDestroy: extra.can_destroy }),
      ...(extra.blocking_tick !== undefined && { blockingTick: extra.blocking_tick })
    }
  }

  /** The form of the item in the hand: the client does not say its stack id. */
  writeHeld (item: ItemLike | undefined, packet: 'click' | 'select' | 'change'): ItemOut | ItemV4Out {
    const { heldNumber, resultForm } = this.version
    const plain: ItemOut = item ? this.writePlain(item) : { network_id: 0, count: 0, metadata: 0, block_runtime_id: 0, extra: heldNumber[packet] || resultForm === 'auxiliary' ? this.extra({ name: 'air', count: 0 }) : undefined }
    if (resultForm === 'auxiliary') return plain
    if (heldNumber[packet]) return { ...plain, has_stack_id: 0 }
    return { ...plain, count: item?.count ?? 0, metadata: item?.metadata ?? 0, block_runtime_id: item?.blockId ?? 0, has_stack_id: false }
  }

  /** The form of a request's results up to 1.26.30. */
  writePlain (item: ItemLike): ItemOut {
    const base = { network_id: this.networkId(item.name) }
    const extra = this.extra(item)
    if (this.version.resultForm === 'auxiliary') return { ...base, auxiliary_value: (item.metadata ?? 0) << 8 | item.count, ...extra, blocking_tick: Array.isArray(extra.blocking_tick) ? BigInt(extra.blocking_tick.valueOf() as bigint) : extra.blocking_tick }
    return { ...base, count: item.count, metadata: item.metadata ?? 0, block_runtime_id: item.blockId ?? 0, extra }
  }

  /** The form of a request's results from 1.26.40. */
  writeDescriptor (item: ItemLike): DescriptorOut {
    // for a block the client expects the number of its state: a dispenser is 3
    return { type: 'name', legacy_type: 1, name: fullName(item.name), metadata: item.metadata || (item.variant ?? 0), count: item.count, block_runtime_id: item.blockId ?? 0, extra: this.extra(item) }
  }

  private extra (item: ItemLike) {
    return {
      has_nbt: item.nbt !== undefined,
      nbt: item.nbt && { version: 1, nbt: item.nbt },
      can_place_on: item.canPlaceOn ?? [],
      can_destroy: item.canDestroy ?? [],
      blocking_tick: item.blockingTick ?? 0n
    }
  }

  readIngredient (raw: PacketIngredient): Ingredient {
    const { count = 0, network_id: id } = raw
    const metadata = (value: number | undefined) => value === ANY ? undefined : value
    const type = raw.descriptor_type ?? raw.type
    switch (type) {
      case undefined: return id ? { type: 'item', name: this.nameOf(id), metadata: metadata(raw.network_data), count } : { type: 'empty', count }
      case 'int_id_meta': return id ? { type: 'item', name: this.nameOf(id), metadata: metadata(raw.metadata), count } : { type: 'empty', count }
      // 1.26.70 also names an item with its metadata: "minecraft:acacia_planks:0"
      case 'string_id_meta': case 'name': return { type: 'item', name: shortName(raw.name ?? '').replace(/:\d+$/, ''), metadata: metadata(raw.metadata), count }
      case 'item_tag': return { type: 'tag', tag: raw.tag ?? '', count }
      case 'molang': return { type: 'molang', expression: raw.expression ?? '', version: raw.version ?? 0, count }
      case 'complex_alias': return { type: 'alias', name: shortName(raw.name ?? ''), count }
      default: return { type: 'empty', count }
    }
  }

  /** The form of a craft_recipe_auto action up to 1.26.30. */
  writeIngredient (ingredient: Ingredient): IngredientOut {
    const { count } = ingredient
    switch (ingredient.type) {
      case 'item': return { type: 'int_id_meta', network_id: this.networkId(ingredient.name), metadata: ingredient.metadata ?? ANY, count }
      case 'molang': return { type: 'molang', expression: ingredient.expression, version: ingredient.version, count }
      case 'tag': return { type: 'item_tag', tag: ingredient.tag, count }
      case 'alias': return { type: 'complex_alias', name: fullName(ingredient.name), count }
      case 'empty': return { type: 'int_id_meta', network_id: 0, count }
    }
  }

  /** The form of a craft_recipe_auto action from 1.26.40. */
  writeNamedIngredient (ingredient: Ingredient): NamedIngredientOut {
    const { count } = ingredient
    switch (ingredient.type) {
      case 'item': return { type: 'name', legacy_type: 1, name: fullName(ingredient.name), metadata: ingredient.metadata ?? ANY, count }
      case 'molang': return { type: 'molang', legacy_type: 2, expression: ingredient.expression, version: ingredient.version, count }
      case 'tag': return { type: 'item_tag', legacy_type: 3, tag: ingredient.tag, count }
      case 'alias': throw new Error(`A request cannot name the alias ${ingredient.name}`)
      case 'empty': return { type: 'invalid', legacy_type: 0, count }
    }
  }
}
