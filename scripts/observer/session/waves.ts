// Which waves under a boat are big ones. Chance makes three in a hundred big, and until 1.26.10 a recording does not say which. But each
// boat has a timer of its own, which starts with the boat, and its height follows from it: only the right waves lead through all the heights.

/** What is known of a tick in which the player steers a boat. */
export interface BoatTick {
  tick: number
  /** How fast it goes over the water after the tick. */
  speed: number
  /** Its height after the tick, where a packet says it. */
  exact?: number | undefined
  /** Its height as a frame shows it, somewhere on the way of the next tick. */
  shown?: number | undefined
  /** How fast it goes up after the tick, where the input says it. */
  rises?: number | undefined
}

export interface Ride {
  /** Before the first tick. */
  height: number
  timer: number
  ticks: BoatTick[]
}

interface Way { y: number, vy: number, timer: number, big: number[], off: number }

const f = Math.fround, BIG = 10
/** How far off a height may be that a packet says, and one that a frame shows. */
const EXACT = 1e-5, SHOWN = 1e-4
/** How many ways are followed at once, and how many big waves the boat can have had before. */
const WAYS = 3000, EARLIER = 8
/** For how many ticks the server can still move a boat that the player has got on. */
const SETTLES = 20

/** The speed up or down that the water gives: as in prismarine-physics, for the versions before 1.26.20. */
function floats (y: number, vy: number, timer: number): number {
  const lift = Math.min(f(f(f(1 - f(y - Math.floor(y))) * f(0.9)) + f(0.1)), 1)
  const wave = f(f(f(Math.sin(timer)) + 1) * f(0.035))
  return Math.min(f(f(f(lift - wave) + f(-0.1)) * f(0.15)), f(f(vy * f(0.7)) + f(0.05)))
}

/** All ways that the heights allow. In the first ticks, `led` of them, what the server has said before can still move the boat: its height is only what is said of it. */
function follow (ticks: readonly BoatTick[], starts: Way[], led: number): { way: Way, length: number } {
  let ways = starts, length = 0
  for (const { tick, speed, exact, shown, rises } of ticks) {
    const next = new Map<string, Way>(), free = length < led
    for (const way of ways) {
      const goes = f(way.y + way.vy), y = free ? exact ?? shown ?? goes : goes
      for (const isBig of [false, true]) {
        const timer = way.timer + f((speed * 30 + 1) * (isBig ? BIG : 1) * 0.05)
        const vy = floats(y, f(f(way.vy + f(-0.04)) * f(0.98)), timer)
        const miss = Math.max(exact === undefined ? 0 : Math.abs(exact - y), rises === undefined ? 0 : Math.abs(rises - vy))
        const beside = shown === undefined ? 0 : Math.max(0, Math.min(y, y + vy) - shown, shown - Math.max(y, y + vy))
        if (!free && (miss > EXACT || beside > SHOWN)) continue
        const off = way.off + miss ** 2 + (free ? (goes - y) / 100 : beside / 10) ** 2, key = `${timer.toFixed(6)} ${y}`, other = next.get(key)
        if (!other || off < other.off) next.set(key, { y, vy, timer, big: isBig ? [...way.big, tick] : way.big, off })
      }
    }
    if (!next.size) break
    length++
    // of two that fit as well the one with less chance in it
    ways = [...next.values()].sort((a, b) => a.off - b.off || a.big.length - b.big.length).slice(0, WAYS)
  }
  return { way: ways[0]!, length }
}

/** The ticks with a big wave, those before the ride among them, and for how many ticks of the ride they fit. */
export function bigWaves ({ height, timer, ticks }: Ride): { big: number[], length: number } {
  const first = ticks[0]!.tick, starts = Array.from({ length: EARLIER }, (_, earlier) => [-1, 0, 1].flatMap(late => {
    const at = timer + 0.05 * late + 0.05 * (BIG - 1) * earlier, big = Array.from({ length: earlier }, (_, ago) => first - 1 - ago)
    // before the first tick it may not have moved yet
    return [0, floats(height, 0, at)].map((vy): Way => ({ y: height, vy, timer: at, big, off: 0 }))
  })).flat()
  let best = follow(ticks, starts, 0)
  for (let led = 1; led <= SETTLES && best.length < ticks.length; led++) {
    const found = follow(ticks, starts, led)
    if (found.length > Math.max(best.length, led)) best = found
  }
  return { big: best.way.big, length: best.length }
}
