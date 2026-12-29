import { DIFFICULTIES } from '../environment.ts'
import type { Handler } from './handler.ts'

export const setDifficulty: Handler<'set_difficulty'> = ({ environment }, { difficulty }) => {
  environment.difficulty = DIFFICULTIES[difficulty] ?? environment.difficulty
}
