// The few NBT tags that are read and made here.
import type { NBT, Tag } from './protocol/index.ts'

export type Tagged = Record<string, Tag | undefined>

export const root = (value: Tagged): NBT => ({ type: 'compound', name: '', value }) as NBT
export const int = (value: number) => ({ type: 'int', value }) as Tag
export const short = (value: number) => ({ type: 'short', value }) as Tag
export const string = (value: string) => ({ type: 'string', value }) as Tag
export const compound = (value: Tagged) => ({ type: 'compound', value }) as Tag
export const compounds = (value: Tagged[]) => ({ type: 'list', value: { type: 'compound', value } }) as Tag

/** The number in a tag; undefined for other tags. */
export const numberIn = (tag: Tag | undefined): number | undefined => typeof tag?.value === 'number' ? tag.value : undefined
export const stringIn = (tag: Tag | undefined): string | undefined => typeof tag?.value === 'string' ? tag.value : undefined
export const compoundIn = (tag: Tag | undefined): Tagged | undefined => tag?.type === 'compound' ? tag.value : undefined
export const compoundsIn = (tag: Tag | undefined): Tagged[] => tag?.type === 'list' && tag.value.type === 'compound' ? tag.value.value as Tagged[] : []
