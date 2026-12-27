import type { PacketsOut, Vec3 } from '../packets.ts'

/** The screen of a lectern closes at a page. */
export const lecternPage = (position: Vec3, page: number, pages: number): PacketsOut['lectern_update'] => ({ page, page_count: pages, position, drop_book: false })
