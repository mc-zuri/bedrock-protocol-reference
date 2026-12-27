// The few NBT tags that are read and made here.
import type { NBT, Tag } from './packets.ts'

export type Tagged = Record<string, Tag | undefined>

export const root = (value: Tagged): NBT => ({ type: 'compound', name: '', value }) as NBT
export const int = (value: number) => ({ type: 'int', value }) as Tag
export const short = (value: number) => ({ type: 'short', value }) as Tag
export const string = (value: string) => ({ type: 'string', value }) as Tag
export const compound = (value: Tagged) => ({ type: 'compound', value }) as Tag
export const compounds = (value: Tagged[]) => ({ type: 'list', value: { type: 'compound', value } }) as Tag
/** A list without entries has no type. */
export const pagesOf = (pages: string[]) => pages.length ? compounds(pages.map(text => ({ photoname: string(''), text: string(text) }))) : ({ type: 'list', value: { type: 'end', value: [] } }) as unknown as Tag

/** The level of an enchantment on an item, 0 without it. */
export function enchantmentIn (nbt: NBT | undefined, id: number): number {
  const found = compoundsIn(nbt?.value['ench']).find(one => numberIn(one['id']) === id)
  return numberIn(found?.['lvl']) ?? 0
}

/** The number in a tag; undefined for other tags. */
export const numberIn = (tag: Tag | undefined): number | undefined => typeof tag?.value === 'number' ? tag.value : undefined
/** A long is a bigint, or its high and its low half. */
export const longIn = (tag: Tag | undefined): bigint | undefined => tag?.type !== 'long' ? undefined : typeof tag.value === 'bigint' ? tag.value : BigInt(tag.value[0]) << 32n | BigInt(tag.value[1] >>> 0)
export const stringIn = (tag: Tag | undefined): string | undefined => typeof tag?.value === 'string' ? tag.value : undefined
export const compoundIn = (tag: Tag | undefined): Tagged | undefined => tag?.type === 'compound' ? tag.value : undefined
export const compoundsIn = (tag: Tag | undefined): Tagged[] => tag?.type === 'list' && tag.value.type === 'compound' ? tag.value.value as Tagged[] : []
