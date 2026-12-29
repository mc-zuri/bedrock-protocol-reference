// The bars of the bosses.
import type { PacketsIn } from '../protocol/packets.ts'

/** The names of the numbers that the packets have until 1.26.20. */
const COLORS = ['pink', 'blue', 'red', 'green', 'yellow', 'purple', 'rebecca_purple', 'white']
const OVERLAYS = ['progress', 'notched_6', 'notched_10', 'notched_12', 'notched_20']

export interface BossBar {
  title: string
  /** From 0 to 1. */
  progress: number
  color: string
  /** Into how many parts it is cut: "notched_6". */
  overlay: string
}

const nameOf = (value: string | number | undefined, names: string[]): string | undefined => typeof value === 'number' ? names[value] : value

/** What a packet says of a bar; from 1.26.30 each has all of it. */
export function barOf ({ type, title, progress, bar_progress: before = progress, color, overlay }: PacketsIn['boss_event'], bar?: BossBar): BossBar {
  const all = type === 'show_bar', changes = (...types: string[]) => all || types.includes(String(type)), old = bar ?? { title: '', progress: 1, color: 'pink', overlay: 'progress' }
  return {
    title: changes('set_bar_title') ? title ?? old.title : old.title,
    progress: changes('set_bar_progress') ? before ?? old.progress : old.progress,
    color: changes('update_properties', 'texture') ? nameOf(color, COLORS) ?? old.color : old.color,
    overlay: changes('update_properties', 'texture') ? nameOf(overlay, OVERLAYS) ?? old.overlay : old.overlay
  }
}
