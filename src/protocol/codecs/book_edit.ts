import type { HotbarSlot } from '../enums.ts'
import type { PacketsOut } from '../packets.ts'

type Out = PacketsOut['book_edit']

// the slot has another name from 1.26.0
const edit = (slot: HotbarSlot, what: Omit<Out, 'slot' | 'inventory_slot'>): Out => ({ slot, inventory_slot: slot, ...what })

export const replacePage = (slot: HotbarSlot, page: number, text: string): Out => edit(slot, { type: 'replace_page', page_number: page, text, photo_name: '' })
export const addPage = (slot: HotbarSlot, page: number, text: string): Out => edit(slot, { type: 'add_page', page_number: page, text, photo_name: '' })
export const deletePage = (slot: HotbarSlot, page: number): Out => edit(slot, { type: 'delete_page', page_number: page })
export const swapPages = (slot: HotbarSlot, one: number, other: number): Out => edit(slot, { type: 'swap_pages', page1: one, page2: other })
export const signBook = (slot: HotbarSlot, { title, author, xuid }: { title: string, author: string, xuid: string }): Out => edit(slot, { type: 'sign', title, author, xuid })
