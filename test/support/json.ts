// JSON has no bigint: 5n is "5n", and the text "5n" is "\\5n"

export const toJson = (value: unknown): string => JSON.stringify(value, (_key, v: unknown) => typeof v === 'bigint' ? `${v}n` : typeof v === 'string' && /^\\*-?\d+n$/.test(v) ? `\\${v}` : v)
export const fromJson = (text: string): unknown => JSON.parse(text, (_key, v: unknown) => {
  if (typeof v !== 'string' || !/^\\*-?\d+n$/.test(v)) return v
  return v.startsWith('\\') ? v.slice(1) : BigInt(v.slice(0, -1))
})

/** JSON to read: what fits into a line is on one. */
export function toPrettyJson (value: unknown, width = 180, indent = '', used = 0): string {
  const line = toJson(value)
  if (typeof value !== 'object' || value === null || indent.length + used + line.length <= width) return line
  const inner = `${indent}  `
  const parts = Array.isArray(value)
    ? value.map(v => toPrettyJson(v, width, inner))
    : Object.entries(value).filter(([, v]) => v !== undefined).map(([key, v]) => `${JSON.stringify(key)}: ${toPrettyJson(v, width, inner, key.length + 4)}`)
  const [open, close] = Array.isArray(value) ? '[]' : '{}'
  return parts.length ? `${open}\n${parts.map(part => inner + part).join(',\n')}\n${indent}${close}` : `${open}${close}`
}
