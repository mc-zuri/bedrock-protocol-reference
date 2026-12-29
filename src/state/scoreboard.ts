// The objectives that the client shows, and their scores.

export interface Score {
  score: number
  /** The unique id of the player or the entity that has it. */
  entityId?: bigint
  /** The name, where it is of nobody in the world. */
  name?: string
}

export interface Shown { objective: string, title: string, criteria: string, ascending: boolean }

export interface ScoreboardState {
  /** By where it is shown: "sidebar", "list" or "belowname". */
  shown: Map<string, Shown>
  /** By objective, and in it by the id of the line. */
  scores: Map<string, Map<bigint, Score>>
}

export const createScoreboard = (): ScoreboardState => ({ shown: new Map(), scores: new Map() })
