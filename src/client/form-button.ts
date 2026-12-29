import { ActionError } from '../errors.ts'

/** By its text, or its number from 0. */
export function indexIn (title: string, texts: readonly string[], wanted: number | string): number {
  const index = typeof wanted === 'string' ? texts.indexOf(wanted) : wanted
  if (texts[index] === undefined) throw new ActionError('not_possible', `The form "${title}" has no ${JSON.stringify(wanted)}, but ${texts.join(', ')}`)
  return index
}
