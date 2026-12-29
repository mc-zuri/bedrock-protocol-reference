// The texts of a server: words, or parts, of which some are names of texts that the game has in the player's language.

/** The texts of the game by their names. */
export type Words = Readonly<Record<string, string>>

const isRecord = (raw: unknown): raw is Record<string, unknown> => typeof raw === 'object' && raw !== null

export function textIn (raw: unknown, words: Words): string {
  if (typeof raw === 'string') return raw
  if (Array.isArray(raw)) return raw.map(part => textIn(part, words)).join('')
  if (!isRecord(raw)) return ''
  const { rawtext, text, translate, with: values } = raw
  if (rawtext !== undefined) return textIn(rawtext, words)
  if (typeof translate !== 'string') return textIn(text, words)
  const parts: unknown = isRecord(values) && !Array.isArray(values) ? values['rawtext'] : values
  return filled(words[translate] ?? translate, Array.isArray(parts) ? parts.map(part => textIn(part, words)) : [])
}

/** The same where parts come as JSON in a text. */
export const writtenIn = (raw: string, words: Words): string => textIn(raw.startsWith('{"rawtext"') ? JSON.parse(raw) : raw, words)

/** Puts the values where the text has %s, or %1$s or %1 for the first one. */
function filled (text: string, values: readonly string[]): string {
  let next = 0
  return text.replace(/%(?:(\d)(?:\$[sd])?|[sd]|%)/g, (found, place?: string) => found === '%%' ? '%' : values[place === undefined ? next++ : Number(place) - 1] ?? found)
}
