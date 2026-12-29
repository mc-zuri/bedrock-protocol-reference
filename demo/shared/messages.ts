// What the page and the server of the demo tell each other over socket.io.
export interface Vec { x: number, y: number, z: number }

export const KEYS = ['forward', 'back', 'left', 'right', 'jump', 'sneak', 'sprint'] as const
export type Key = typeof KEYS[number]

/** What can be chosen before the login. */
export interface Choices { versions: Version[], /** Why there is nothing to choose. */ problem?: string }
export interface Version {
  version: string
  /** The installed dedicated server. */
  build: string
  /** The server can send hashes for the runtime ids of blocks. */
  hashes: boolean
}

export interface Login {
  version: string
  hashes: boolean
  cache: boolean
  world: 'flat' | 'normal'
  gameMode: 'survival' | 'creative'
}

/** How far the login is. `out`: nobody plays, and `message` says why when something has failed. */
export interface Status { stage: 'out' | 'server' | 'joining' | 'playing', message?: string, version?: string }

/** The highest blocks of a column, from the north west: x first. */
export interface MapColumn { x: number, z: number, names: string[], /** In `names`, or -1. */ tops: number[], heights: number[] }

/** The way that the player goes: nothing when it has ended. Not `complete`: as near as the search has got. */
export interface Route { path: Vec[], complete: boolean }
export interface Walk { state: 'going' | 'there' | 'stopped' | 'failed', to: Vec, message?: string }
/** Those of `goto`. */
export interface WalkOptions { sprint: boolean, jumpGaps: boolean, avoidEntities: boolean, maxDrop: number }

/** The player after a tick. */
export interface Pose {
  tick: number
  /** Of the feet. */
  position: Vec
  /** From there to the eyes. */
  eyes: number
  yaw: number
  pitch: number
  sneaking: boolean
  sprinting: boolean
  onGround: boolean
}

export interface EntityView {
  id: string
  /** "cow" */
  type: string
  name?: string
  /** Of an item that lies there. */
  item?: string
  position: Vec
  yaw: number
  headYaw: number
  pitch: number
}

/** The boxes of the blocks in a section. */
export interface Shapes extends Vec {
  /** 4096 numbers of 16 bits, x first, then z, then y: 0 stops nothing, others are in `boxes`. */
  cells?: ArrayBuffer
  /** Those that are new to the page: from and to within the block. */
  boxes: Array<[number, number[][]]>
}

export interface ToPage {
  choices: (choices: Choices) => void
  status: (status: Status) => void
  /** A new world: what the page has is forgotten. */
  world: (world: { version: string, hashes: boolean, /** 0 is the overworld, 1 the nether, 2 the end. */ dimension: number }) => void
  /** In chunks. `blocks` is the column as prismarine-chunk writes it. */
  column: (at: { x: number, z: number, blocks: string }) => void
  map: (column: MapColumn) => void
  route: (route: Route) => void
  walk: (walk: Walk) => void
  columnGone: (at: { x: number, z: number }) => void
  /** The runtime ids of both layers. */
  block: (at: Vec, layers: Array<number | undefined>) => void
  /** What stops the camera there, in sections: a section with nothing has no `cells`. */
  shapes: (section: Shapes) => void
  pose: (pose: Pose) => void
  /** Something else than the page has turned the player: looks from before that are dropped. */
  turned: (look: { yaw: number, pitch: number, turn: number }) => void
  entities: (changed: EntityView[], gone: string[]) => void
  /** Of the session: how often the server has moved the player back, and the packets that could not be read. */
  health: (health: { corrections: number, problems: string[] }) => void
}

export interface ToServer {
  login: (login: Login) => void
  logout: () => void
  key: (key: Key, pressed: boolean) => void
  releaseKeys: () => void
  /** Walks to a block that was clicked; `face` is the way out of its side. */
  goTo: (block: Vec, face: Vec, options: WalkOptions) => void
  stop: () => void
  /** `turn` is that of the last `turned`. */
  look: (look: { yaw: number, pitch: number, turn: number }) => void
}
