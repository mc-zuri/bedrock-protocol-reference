import type { ScriptScreen } from '../protocol/codecs/data_driven_ui.ts'
import { writtenIn } from '../state/form-text.ts'
import { viewOf, type ScriptElement } from '../state/script-screen.ts'
import type { Client } from './client.ts'
import { indexIn } from './form-button.ts'

/** The screen of a script, as it is now: the script can change it while it is open. */
export class ScriptForm {
  readonly id: number
  /** `message_box` or `custom_form`. */
  readonly kind: string
  private readonly client: Client
  private readonly screen: ScriptScreen

  constructor (client: Client, screen: ScriptScreen) {
    this.client = client
    this.screen = screen
    this.id = screen.id
    this.kind = screen.kind
  }

  get title (): string { return this.view.title }
  get body (): string { return this.view.body }
  get elements (): readonly ScriptElement[] { return this.view.elements }

  /** Presses a button, by its text or its number from 0 among the buttons. */
  select (button: number | string): void {
    const { title, elements, buttons } = this.view
    this.client.forms.press(buttons[indexIn(title, elements.flatMap(element => element.type === 'button' ? [element.text] : []), button)]!)
  }

  close (): void { this.client.forms.press(this.kind === 'message_box' ? undefined : 'closeButton') }

  private get view () {
    const { forms, globals } = this.client.state
    return viewOf(this.screen, forms.values, raw => writtenIn(raw, globals.registry.language))
  }
}
