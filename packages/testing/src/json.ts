// JSON has no bigint: 5n is "5n"
export const toJson = (value: unknown): string => JSON.stringify(value, (_key, v: unknown) => typeof v === 'bigint' ? `${v}n` : v)
export const fromJson = (text: string): unknown => JSON.parse(text, (_key, v: unknown) => typeof v === 'string' && /^-?\d+n$/.test(v) ? BigInt(v.slice(0, -1)) : v)
