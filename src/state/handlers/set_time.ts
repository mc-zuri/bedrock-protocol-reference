import { OVERWORLD } from '../environment.ts'
import type { Handler } from './handler.ts'

export const setTime: Handler<'set_time'> = ({ environment: { clocks }, player: { tick } }, { time }) => {
  clocks.set(OVERWORLD, { time, at: tick, paused: false })
}
