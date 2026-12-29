// Server-driven UI forms (@minecraft/server-ui): ActionForm, MessageForm, ModalForm.
import { ActionError } from '../errors.ts'
import type { Client } from './client.ts'
import type { Wait } from './waiter.ts'
import { FormCancelReason, modalFormResponse } from '../protocol/codecs/modal_form_response.ts'
import { pressButton, screenClosed, type ScriptScreen } from '../protocol/codecs/data_driven_ui.ts'
import type { ActionFormButton, ModalFormField, OpenForm } from '../state/forms.ts'

/** The protocol from which a value of a script's screen has one name. */
const WHOLE_NAMES = 2259

export type ModalValue = boolean | number | string | null

class BaseForm {
  readonly id: number
  readonly title: string
  protected readonly client: Client

  constructor (client: Client, id: number, title: string) {
    this.client = client
    this.id = id
    this.title = title
  }

  /** Cancels/closes the form. */
  cancel (reason: FormCancelReason = FormCancelReason.Closed): void {
    this.reply(undefined, reason)
  }

  protected reply (data: string | undefined, cancelReason?: FormCancelReason): void {
    this.client.send('modal_form_response', modalFormResponse(this.client.state.globals, { formId: this.id, data, cancelReason }))
    if (this.client.state.forms.current?.id === this.id) this.client.state.forms.current = undefined
  }
}

export class ActionForm extends BaseForm {
  readonly kind = 'form' as const
  readonly content: string
  readonly buttons: readonly ActionFormButton[]

  constructor (client: Client, id: number, title: string, content: string, buttons: readonly ActionFormButton[]) {
    super(client, id, title)
    this.content = content
    this.buttons = buttons
  }

  /** Clicks a button by zero-based index. */
  select (index: number): void { this.reply(`${index}\n`) }
}

export class MessageForm extends BaseForm {
  readonly kind = 'modal' as const
  readonly content: string
  readonly button1: string
  readonly button2: string

  constructor (client: Client, id: number, title: string, content: string, button1: string, button2: string) {
    super(client, id, title)
    this.content = content
    this.button1 = button1
    this.button2 = button2
  }

  /** Chooses button 1 (`true`) or button 2 (`false`). */
  choose (button: 1 | 2): void { this.reply(`${button === 1 ? 'true' : 'false'}\n`) }
}

export class ModalForm extends BaseForm {
  readonly kind = 'custom_form' as const
  readonly fields: readonly ModalFormField[]

  constructor (client: Client, id: number, title: string, fields: readonly ModalFormField[]) {
    super(client, id, title)
    this.fields = fields
  }

  /** Submits an array of field values matching `fields`. */
  submit (values: readonly ModalValue[]): void { this.reply(`[${values.map((value, i) => this.fields[i]?.type === 'slider' && Number.isInteger(value) ? `${String(value)}.0` : JSON.stringify(value)).join(',')}]\n`) }
}

export type FormHandle = ActionForm | MessageForm | ModalForm

export class Forms {
  private readonly client: Client

  constructor (client: Client) { this.client = client }

  get current (): FormHandle | undefined {
    const open = this.client.state.forms.current
    return open && this.wrap(open)
  }

  /** The screen that a script shows by its data, which is no form of JSON. */
  get script (): ScriptScreen | undefined { return this.client.state.forms.script }

  /** Presses a button of that screen: `button1` of a message box, `closeButton` of a custom form. Both close it. */
  press (button: string): void {
    const { client, script } = this, { forms, globals: { version } } = client.state
    if (!script) throw new ActionError('not_possible', 'No screen of a script is open')
    client.send('serverbound_data_store', pressButton(script, button, { of: name => forms.counts.get(name) ?? 0 }, version.protocol >= WHOLE_NAMES))
    if (script.kind !== 'message_box' && button !== 'closeButton') return
    client.send('serverbound_data_driven_screen_closed', screenClosed(script, false))
    forms.script = undefined
  }

  /** The settings are opened: a server may answer with a page of its own for them. */
  openSettings (): void { this.client.send('server_settings_request', {}) }

  /** Waits for the next form opened by the server. */
  async nextForm (wait?: Wait): Promise<FormHandle> {
    const start = this.client.state.forms.history.length
    const open = await this.client.until(() => this.client.state.forms.history[start], 'a modal form', wait)
    return this.wrap(open)
  }

  async nextActionForm (wait?: Wait): Promise<ActionForm> {
    const form = await this.nextForm(wait)
    if (form.kind !== 'form') throw new ActionError('not_possible', `Expected an action form, got ${form.kind}`)
    return form
  }

  async nextMessageForm (wait?: Wait): Promise<MessageForm> {
    const form = await this.nextForm(wait)
    if (form.kind !== 'modal') throw new ActionError('not_possible', `Expected a message form, got ${form.kind}`)
    return form
  }

  async nextModalForm (wait?: Wait): Promise<ModalForm> {
    const form = await this.nextForm(wait)
    if (form.kind !== 'custom_form') throw new ActionError('not_possible', `Expected a custom modal form, got ${form.kind}`)
    return form
  }

  private wrap ({ id, payload }: OpenForm): FormHandle {
    switch (payload.type) {
      case 'form': return new ActionForm(this.client, id, payload.title, payload.content, payload.buttons)
      case 'modal': return new MessageForm(this.client, id, payload.title, payload.content, payload.button1, payload.button2)
      case 'custom_form': return new ModalForm(this.client, id, payload.title, payload.content)
    }
  }
}
