import type { Handler } from './handler.ts'

/** The player goes to another server, which is another connection: the screen of a script closes as if the player had done it. */
export const transfer: Handler<'transfer'> = ({ forms }) => {
  if (forms.script) forms.gone.push({ ...forms.script, left: true })
  forms.script = undefined
}
