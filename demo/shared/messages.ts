// What the page and the server of the demo tell each other over socket.io.
export interface Vec { x: number, y: number, z: number }

export const KEYS = ['forward', 'back', 'left', 'right', 'jump', 'sneak', 'sprint'] as const
export type Key = typeof KEYS[number]

/** What can be chosen before the login. */
export interface Choices { versions: Version[], worlds: Array<{ name: string, version: string }>, /** Why no dedicated server can be chosen. */ problem?: string }
export interface Version {
  version: string
  /** The dedicated server that is installed. */
  build?: string
  /** The server can send hashes for the runtime ids of blocks. */
  hashes: boolean
}

export interface Login {
  /** Empty for a remote server: that of the server. A saved world has its own. */
  version: string
  hashes: boolean
  cache: boolean
  target: Target
  /** The world to save, with a proxy in front of the server. */
  save?: string
}
export const GAME_MODES = ['survival', 'creative', 'adventure', 'spectator'] as const
export type GameMode = typeof GAME_MODES[number]
/** Done with commands of the server: enchanted gear, an elytra with rockets, things to use and to ride, portals, full health. */
export const SETUPS = ['gear', 'elytra', 'yard', 'portals', 'heal'] as const
export type Setup = typeof SETUPS[number]
export type Target =
  | { kind: 'dedicated', world: 'flat' | 'normal', gameMode: GameMode, /** What the player begins with. */ setups: Setup[] }
  /** Without a server of Minecraft: a grid of all blocks, or a saved world. */
  | { kind: 'internal', world?: string }
  | { kind: 'remote', host: string, port: number, /** Of a world that NetherNet has found. */ networkId?: string, /** With a Microsoft account. */ signIn: boolean, /** The address of a SOCKS5 proxy. */ proxy?: string }
  /** With a Microsoft account. Without an invite the page chooses from those of the account. */
  | { kind: 'realm', invite?: string }

/** A server of the local network. */
export type Found = { name: string, version?: string } & ({ transport: 'raknet', host: string, port: number } | { transport: 'nethernet', networkId: string })

/** How far the login is. `out`: nobody plays, and `message` says why when something has failed. */
export interface Status { stage: 'out' | 'server' | 'joining' | 'playing', message?: string, version?: string, /** Belongs to the message. */ link?: string, /** Waits for an `answer`: yes or no, or the number of one of `choices`. */ question?: string, choices?: string[] }

/** The highest blocks of a column, from the north west: x first. */
export interface MapColumn { x: number, z: number, names: string[], /** In `names`, or -1. */ tops: number[], heights: number[] }

/** How the player gets to a step, and the blocks that it digs through, builds with and opens for that. */
export interface RouteStep extends Vec { move: 'walk' | 'jump' | 'gap' | 'drop' | 'boat' | 'fly' | 'glide', breaks: Vec[], places: Vec[], opens: Vec[] }
/** The way that the player goes: nothing when it has ended. Not `complete`: as near as the search has got. */
export interface Route { path: RouteStep[], complete: boolean }
export interface Walk { state: 'going' | 'there' | 'stopped' | 'failed', to: Vec, message?: string }
/** Those of `goto`. */
export interface WalkOptions { sprint: boolean, jumpGaps: boolean, avoidEntities: boolean, avoidMobs: boolean, pourWater: boolean, dig: boolean, build: boolean, openDoors: boolean, boats: boolean, fly: boolean, glide: boolean, maxDrop: number }

/** One picture over the other, each in its colour. */
export type Icon = Array<{ url: string, tint?: string }>
export interface ItemView { name: string, label: string, count: number, icon: Icon, /** From 0 to 1; not for one that is new. */ left?: number, enchanted?: boolean, /** "Sharpness V" */ enchantments?: string[] }
export type Slot = ItemView | null

/** What is over the hotbar, and in it. */
export interface Hud {
  hotbar: Slot[]
  offhand: Slot
  selected: number
  /** Undefined until the server has said it, as all of these. */
  health?: number | undefined
  absorption?: number | undefined
  food?: number | undefined
  /** From 0 to 1; only when some is missing. */
  air?: number | undefined
  level?: number | undefined
  experience?: number | undefined
  effects: Array<{ name: string, level: number, seconds: number }>
  /** `parts` are how many the bar is cut into. */
  bosses: Array<{ name: string, progress: number, color: string, parts: number }>
  gameMode: string
  dead: boolean
  /** Those after the End: the server waits until the player leaves them. */
  credits: boolean
}

/** Something of a workstation to choose: an offer, a pattern, what a stone is cut into. */
export interface Choice { label: string, /** What it gives. */ details?: string[], icon?: Icon, cost?: Array<{ label: string, icon: Icon }>, chosen?: boolean, off?: boolean }
export interface ScreenView {
  type: string
  title: string
  /** Each slot has the number by which a click names it. */
  groups: Array<{ label: string, columns: number, slots: Array<{ id: number, item: Slot, /** A cell of a crafter that takes nothing: a click opens it. */ shut?: boolean }> }>
  cursor: Slot
  /** Undefined where the screen makes nothing. `item` is null when only the server knows it. */
  result?: { ready: boolean, item: Slot, /** Why it cannot be taken. */ note?: string }
  choices: Choice[]
  /** Two choices are made, and then confirmed. */
  beacon?: boolean
  /** The items of the creative inventory can be taken. */
  creative?: boolean
  /** What lies on the lectern; `page` is the left one of the two that are open, from 1. */
  book?: { title: string, author: string, pages: string[], page: number }
  /** The name box of the anvil. */
  name?: string
  /** How far it is, from 0 to 1, by what it is of. */
  progress: Array<{ label: string, value: number }>
}
export type SlotClick = 'left' | 'right' | 'shift' | 'double' | 'drop' | number

/** A part of a form, from the top. `off`: it only shows. */
export type FormPart =
  | { type: 'header' | 'label', text: string }
  | { type: 'divider' | 'spacer' }
  | { type: 'button', text: string, /** Its number, for the answer. */ press: number, /** The address of one. */ picture?: string }
  | { text: string, tooltip?: string, off?: boolean } & (
    | { type: 'toggle', value: boolean }
    | { type: 'slider', value: number, min: number, max: number, step: number }
    | { type: 'dropdown' | 'step_slider', value: number, options: string[] }
    | { type: 'input', value: string, placeholder?: string })
/** What the server asks the player, or an NPC says. */
export interface FormView { /** The answer says for which form it is. */ key: string, kind: 'action' | 'message' | 'modal' | 'npc' | 'script', title: string, body: string, parts: FormPart[], /** On the button that sends the values. */ submit?: string }
export type FormAnswer = { press: number } | { /** One for each part, null for those that ask nothing. */ values: Array<string | number | boolean | null> }

/** What the actions panel asks of the client's API. */
export type Task =
  | { do: 'plan' | 'craft', item: string, count: number }
  | { do: 'smelt', item: string, fuel: string, count: number }
  | { do: 'equip', item: string, to: 'mainhand' | 'offhand' | 'head' | 'chest' | 'legs' | 'feet' }
  | { do: 'toss', item: string, count: number }
  | { do: 'dig' | 'goto', x: number, y: number, z: number }
  | { do: 'consume' }
  /** The nearest one of that type. */
  | { do: 'follow', entity: string }
  /** Keeps what stands between two corners for `build`. */
  | { do: 'copy', x: number, y: number, z: number, toX: number, toY: number, toZ: number }
  /** Builds what was copied, or the file that was opened: its lowest corner is at x y z. */
  | { do: 'build', x: number, y: number, z: number, turns: number, mirror: boolean, /** Takes what it lacks out of the chests around. */ chests: boolean, /** So many more players join for it. */ helpers: number }
export interface TaskResult { task: string, state: 'running' | 'done' | 'failed', text?: string, /** Of the `ActionError`. */ code?: string }

export interface PacketSeen { tick: number, out: boolean, name: string, count: number }
export interface Debug { tick: number, /** Blocks in a second. */ speed: number, rise: number, onGround: boolean, columns: number, entities: number, waiting: number, packets: PacketSeen[] }

/** What the model of a player or a mob shows of it. */
export interface Body {
  /** Those of the protocol that are set: "swimming", "gliding", "riding". */
  flags: string[]
  /** The names of the items. */
  held?: string
  offhand?: string
  armor?: Partial<Record<'head' | 'chest' | 'legs' | 'feet', string>>
}

/** The player after a tick. */
export interface Pose extends Body {
  tick: number
  /** Of the feet. */
  position: Vec
  /** From there to the eyes. */
  eyes: number
  yaw: number
  pitch: number
  onGround: boolean
  inWater: boolean
  /** What it sits on, and how that is turned. */
  vehicle?: { type: string, yaw: number }
}

export interface ParticleView { name: string, position: Vec, /** What is broken. */ block?: string, /** The dragon that breathes. */ entity?: string }

/** What the crosshair is on. */
export interface Aim {
  label: string
  /** Of a block: where its boxes are, from and to within it. */
  block?: { at: Vec, boxes: number[][] }
  /** How much of the block is broken, from 0 to 1, while the button is held. */
  broken?: number
  /** How long that takes with what is in the hand, in seconds; null for never. */
  takes?: number | null
}

export interface Cloud { effect: string, radius: number, /** From 0 to 1 each. */ color: [number, number, number, number] }
export interface EntityView extends Body {
  id: string
  /** "cow" */
  type: string
  name?: string
  /** Of an item that lies there. */
  item?: string
  /** The fishing hook of the player. */
  hooked?: boolean
  /** What a dragon breathes or a lingering potion leaves: it has no model, only particles. */
  cloud?: Cloud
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
  /** One after another; null when the search has ended. */
  found: (server: Found | null) => void
  /** A new world: what the page has is forgotten. */
  world: (world: { version: string, hashes: boolean, /** 0 is the overworld, 1 the nether, 2 the end. */ dimension: number }) => void
  /** In chunks. `blocks` is the column as prismarine-chunk writes it. */
  column: (at: { x: number, z: number, blocks: string }) => void
  map: (column: MapColumn) => void
  route: (route: Route) => void
  hud: (hud: Hud) => void
  /** Null when it is closed. */
  screen: (screen: ScreenView | null) => void
  /** Null when none is open. */
  form: (form: FormView | null) => void
  /** What can be crafted, and what the player has: for the lists of the actions panel. */
  creative: (items: Array<{ entry: number, label: string, icon: Icon }>) => void
  names: (names: { crafts: string[], has: string[] }) => void
  task: (result: TaskResult) => void
  debug: (debug: Debug) => void
  walk: (walk: Walk) => void
  columnGone: (at: { x: number, z: number }) => void
  /** The runtime ids of both layers. */
  block: (at: Vec, layers: Array<number | undefined>) => void
  /** What stops the camera there, in sections: a section with nothing has no `cells`. */
  shapes: (section: Shapes) => void
  pose: (pose: Pose) => void
  /** Null when nothing is within reach. */
  aim: (aim: Aim | null) => void
  /** Something else than the page has turned the player: looks from before that are dropped. */
  turned: (look: { yaw: number, pitch: number, turn: number }) => void
  entities: (changed: EntityView[], gone: string[]) => void
  particles: (particles: ParticleView[]) => void
  /** Of the session: how often the server has moved the player back, and the packets that could not be read. */
  health: (health: { corrections: number, problems: string[] }) => void
}

export interface ToServer {
  login: (login: Login) => void
  logout: () => void
  /** Looks for servers in the local network. */
  search: () => void
  answer: (answer: boolean | number) => void
  key: (key: Key, pressed: boolean) => void
  releaseKeys: () => void
  /** Walks to a block that was clicked; `face` is the way out of its side. */
  goTo: (block: Vec, face: Vec, options: WalkOptions) => void
  stop: () => void
  /** The mouse buttons in the world. */
  attack: (pressed: boolean) => void
  use: (pressed: boolean) => void
  select: (slot: number) => void
  dropHeld: (all: boolean) => void
  respawn: () => void
  leaveCredits: () => void
  openInventory: () => void
  closeScreen: () => void
  clickSlot: (id: number, click: SlotClick) => void
  /** Beside the slots. */
  dropCursor: (one: boolean) => void
  takeResult: (shift: boolean) => void
  choose: (index: number) => void
  takeCreative: (entry: number, shift: boolean) => void
  confirmBeacon: (primary: number, secondary: number) => void
  rename: (name: string) => void
  /** Null closes it. */
  answerForm: (key: string, answer: FormAnswer | null) => void
  /** The server may have a page for the settings: it comes as a form. */
  openSettings: () => void
  run: (task: Task) => void
  cancelTask: () => void
  /** An .mcstructure file to build. */
  openStructure: (name: string, file: ArrayBuffer) => void
  /** Whether the player eats by itself. */
  eatWhenHungry: (on: boolean) => void
  /** Whether the panel is open. */
  watchDebug: (on: boolean) => void
  setup: (setup: Setup) => void
  give: (item: string, count: number) => void
  gameMode: (mode: GameMode) => void
  /** For the console of the server. */
  command: (line: string) => void
  /** `turn` is that of the last `turned`. */
  look: (look: { yaw: number, pitch: number, turn: number }) => void
}
