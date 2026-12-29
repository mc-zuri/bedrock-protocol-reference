// A map colour for each block name: the common ground blocks by hand, the rest from the name.

const KNOWN: Array<[RegExp, string]> = [
  [/^unknown$/, '#ff00ff'],
  [/^(flowing_)?water$/, '#3f6fd8'],
  [/^(flowing_)?lava$/, '#e0601a'],
  [/^grass(_block)?$/, '#6f9e45'],
  [/(^|_)(short_grass|tall_grass|fern|large_fern|tallgrass|double_plant)$/, '#5f8f3a'],
  [/leaves/, '#3f7a2a'],
  [/(log|wood|stem|hyphae)$/, '#6b5232'],
  [/planks|bookshelf/, '#a8864f'],
  [/^(dirt|coarse_dirt|dirt_with_roots|rooted_dirt|farmland|grass_path|dirt_path)$/, '#8a6342'],
  [/^podzol$/, '#6a4b2b'],
  [/^mycelium$/, '#7d6a78'],
  [/^(sand|suspicious_sand)$/, '#dccf9e'],
  [/^red_sand$/, '#b8642c'],
  [/sandstone/, '#d6c58f'],
  [/^(gravel|suspicious_gravel)$/, '#857f7c'],
  [/^clay$/, '#9fa5b1'],
  [/^(snow|snow_layer|powder_snow)$/, '#f2f7f8'],
  [/ice$/, '#9cc0f0'],
  [/^(stone|cobblestone|andesite|stone_bricks|smooth_stone)$/, '#7d7d7d'],
  [/^(granite|polished_granite)$/, '#9a6c58'],
  [/^(diorite|polished_diorite)$/, '#bcbcbc'],
  [/deepslate/, '#4d4d52'],
  [/^(tuff|calcite)$/, '#8f8f88'],
  [/terracotta|hardened_clay/, '#985e43'],
  [/^(netherrack|nether_brick)$/, '#6e3533'],
  [/^(end_stone)$/, '#dbdea0'],
  [/^bedrock$/, '#353535'],
  [/(kelp|seagrass)/, '#2e6b3a'],
  [/^(lily_pad|waterlily)$/, '#2f7a2f'],
  [/(^|_)ore$/, '#8f8f8f'],
  [/glass/, '#c9e4ef']
]

const cache = new Map<string, [number, number, number]>()

function hex (color: string): [number, number, number] {
  return [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)) as [number, number, number]
}

// a stable colour for a name no rule knows
function fromName (name: string): [number, number, number] {
  let hash = 2166136261
  for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 16777619)
  const h = (hash >>> 0) % 360
  const s = 0.35
  const l = 0.55
  const f = (n: number): number => {
    const k = (n + h / 30) % 12
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
  }
  return [f(0), f(8), f(4)]
}

export function blockColor (name: string): [number, number, number] {
  let color = cache.get(name)
  if (!color) {
    const rule = KNOWN.find(([pattern]) => pattern.test(name))
    color = rule ? hex(rule[1]) : fromName(name)
    cache.set(name, color)
  }
  return color
}
